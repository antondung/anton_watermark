import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import * as ort from 'onnxruntime-web/wasm';

import {
  splitMaskIntoClusters,
  computeContextCrop,
  expandMaskWithCastShadow,
  harmonizeAndStitchPatch,
  prepareLamaInput,
  parseLamaOutput,
  prepareMiganInput,
  parseMiganOutput,
  restorePhotoCanvas,
  inpaintRgbaBuffer
} from './webapp/inpaint-engine.js';

// 1. Test phân cụm độc lập & cắt vùng có ngữ cảnh (Context-Aware Square Crop)
{
  const W = 2400;
  const H = 1800;
  const mask = new Uint8Array(W * H);

  // Cụm 1 ở góc trên trái (180..320, 200..440)
  for (let y = 200; y < 440; y++) {
    for (let x = 180; x < 320; x++) mask[y * W + x] = 255;
  }
  // Cụm 2 ở góc dưới phải (1800..1950, 1100..1450)
  for (let y = 1100; y < 1450; y++) {
    for (let x = 1800; x < 1950; x++) mask[y * W + x] = 255;
  }

  const clusters = splitMaskIntoClusters(mask, W, H);
  assert.equal(clusters.length, 2, `Phải tách thành 2 cụm độc lập, nhận được ${clusters.length}`);

  const crop1 = computeContextCrop(clusters[0], W, H, 2.25);
  assert.equal(crop1.side, Math.round(240 * 2.25)); // 540
  assert(crop1.x1 <= clusters[0].x1 && crop1.x2 >= clusters[0].x2);
  assert(crop1.y1 <= clusters[0].y1 && crop1.y2 >= clusters[0].y2);

  const crop2 = computeContextCrop(clusters[1], W, H, 2.25);
  assert.equal(crop2.side, Math.round(350 * 2.25)); // 788
}

// 2. Test thuật toán tự bắt bóng đổ (Shadow-Catcher) & bảo vệ vật thể màu khác kế bên
{
  const W = 400;
  const H = 400;
  const rgba = new Uint8ClampedArray(W * H * 4);
  const mask = new Uint8Array(W * H);

  // Nền gạch sáng trung tính (210, 205, 195)
  for (let i = 0; i < W * H; i++) {
    rgba[i * 4] = 210;
    rgba[i * 4 + 1] = 205;
    rgba[i * 4 + 2] = 195;
    rgba[i * 4 + 3] = 255;
  }

  // Hình người ở giữa (x=170..230, y=100..260) được khoanh mask
  for (let y = 100; y < 260; y++) {
    for (let x = 170; x < 230; x++) {
      const idx = y * W + x;
      rgba[idx * 4] = 40; rgba[idx * 4 + 1] = 70; rgba[idx * 4 + 2] = 160;
      mask[idx] = 255;
    }
  }

  // Vệt bóng đổ dưới chân (x=175..245, y=260..310): tối hơn nền (~115, 112, 106) nhưng cùng sắc độ nền
  for (let y = 260; y < 310; y++) {
    for (let x = 175; x < 245; x++) {
      const idx = y * W + x;
      rgba[idx * 4] = 115; rgba[idx * 4 + 1] = 112; rgba[idx * 4 + 2] = 106;
    }
  }

  // Một chiếc ghế đỏ nằm tách biệt bên phải (x=290..350, y=240..310) -> KHÔNG được ăn lẹm vào mask
  for (let y = 240; y < 310; y++) {
    for (let x = 290; x < 350; x++) {
      const idx = y * W + x;
      rgba[idx * 4] = 200; rgba[idx * 4 + 1] = 30; rgba[idx * 4 + 2] = 30;
    }
  }

  const expanded = expandMaskWithCastShadow(rgba, mask, W, H, { autoShadow: true, edgeDilatePx: 2 });
  // Giữa vùng bóng đổ (205, 290) phải được tự động gộp vào mask!
  assert.equal(expanded[290 * W + 205], 255, 'Vùng bóng đổ dưới chân phải được gộp tự động');
  // Giữa chiếc ghế đỏ bên phải (320, 275) không bị ăn lẹm
  assert.equal(expanded[275 * W + 320], 0, 'Vật thể màu khác bên cạnh không được bị ăn lẹm');
}

// 3. Test hậu xử lý Poisson Membrane + Khớp nhiễu hạt thật + Bảo toàn 100% pixel ngoài biên
{
  const W = 256;
  const H = 256;
  const baseRgba = new Uint8ClampedArray(W * H * 4);
  const maskFull = new Uint8Array(W * H);

  // Nền xám (120) có nhiễu hạt cảm biến thật sigma ~ 6
  let s = 12345;
  const rand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return (s / 4294967296) - 0.5;
  };
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const n = (rand() + rand()) * 11.0; // std ~ 6.3
      const v = Math.max(0, Math.min(255, Math.round(120 + n)));
      const o = (y * W + x) * 4;
      baseRgba[o] = v; baseRgba[o + 1] = v; baseRgba[o + 2] = v; baseRgba[o + 3] = 255;
    }
  }

  const origCopy = new Uint8ClampedArray(baseRgba);

  // Mask 60x60 ở tâm (98..158)
  for (let y = 98; y < 158; y++) {
    for (let x = 98; x < 158; x++) maskFull[y * W + x] = 255;
  }

  // Patch dự đoán bị lệch sáng +24 (144 thay vì 120) và mịn phẳng hoàn toàn (không hạt)
  const patchRgbFloat = new Float32Array(W * H * 3);
  patchRgbFloat.fill(144);

  const cropBox = { x1: 0, y1: 0, x2: W, y2: H, side: W, validX1: 0, validY1: 0, validX2: W, validY2: H };
  harmonizeAndStitchPatch({
    baseRgba,
    baseW: W,
    baseH: H,
    patchRgbFloat,
    maskFullUint8: maskFull,
    cropBox,
    featherPx: 8,
    unsharpAmount: 0.25,
    addGrain: true
  });

  // Kiểm tra:
  // (a) Pixel xa ngoài biên (10, 10) bảo toàn bit-exact
  assert.equal(baseRgba[(10 * W + 10) * 4], origCopy[(10 * W + 10) * 4], 'Ngoài vùng xóa phải giữ nguyên gốc 100%');

  // (b) Độ lệch trung bình ở tâm vùng xóa giảm mạnh (từ +24 xuống < +6)
  let sumCenter = 0, cntCenter = 0, sumSqDiff = 0;
  for (let y = 112; y < 144; y++) {
    for (let x = 112; x < 144; x++) {
      const val = baseRgba[(y * W + x) * 4];
      sumCenter += val;
      cntCenter++;
    }
  }
  const meanCenter = sumCenter / cntCenter;
  assert(Math.abs(meanCenter - 120) < 6.0, `Mean vùng xóa (${meanCenter.toFixed(1)}) phải khớp nền 120`);

  for (let y = 112; y < 144; y++) {
    for (let x = 112; x < 144; x++) {
      const d = baseRgba[(y * W + x) * 4] - meanCenter;
      sumSqDiff += d * d;
    }
  }
  const grainStd = Math.sqrt(sumSqDiff / cntCenter);
  assert(grainStd > 2.5, `Vùng xóa phải có lớp nhiễu hạt khớp ảnh thật (std=${grainStd.toFixed(2)})`);
}

// 4. Test suy luận ONNX thật End-to-End (Chế độ Xóa nhanh LaMa & Xóa kỹ 2 lượt LaMa + MI-GAN v2)
{
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.wasmPaths = pathToFileURL(path.resolve('node_modules/onnxruntime-web/dist') + path.sep).href;

  const lamaSess = await ort.InferenceSession.create(fs.readFileSync('models/lama_512_int8.onnx'), { executionProviders: ['wasm'] });
  const miganSess = await ort.InferenceSession.create(fs.readFileSync('models/migan_pipeline_v2.onnx'), { executionProviders: ['wasm'] });

  const realRunner = async (kind, rgb512, mask512) => {
    if (kind === 'migan') {
      const { image, mask } = prepareMiganInput(rgb512, mask512, 512);
      const res = await miganSess.run({
        image: new ort.Tensor('uint8', image, [1, 3, 512, 512]),
        mask: new ort.Tensor('uint8', mask, [1, 1, 512, 512])
      });
      return parseMiganOutput(res.result.data, 512);
    }
    const inp = prepareLamaInput(rgb512, mask512, 512);
    const res = await lamaSess.run({
      input: new ort.Tensor('float32', inp, [1, 4, 512, 512])
    });
    return parseLamaOutput(res.output.data, 512);
  };

  // Tạo ảnh nền gỗ/sọc kiến trúc (640x640) có một khối đỏ che ngang giữa
  const W = 640, H = 640;
  const scene = new Uint8ClampedArray(W * H * 4);
  const cleanTruth = new Uint8ClampedArray(W * H * 4);
  const mask = new Uint8Array(W * H);

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      // Nền tường & đường viền kiến trúc ngang đều đặn
      const isStripe = (y % 40) < 6;
      const r = isStripe ? 95 : 195;
      const g = isStripe ? 75 : 175;
      const b = isStripe ? 55 : 145;
      const o = (y * W + x) * 4;
      cleanTruth[o] = r; cleanTruth[o + 1] = g; cleanTruth[o + 2] = b; cleanTruth[o + 3] = 255;

      if (x >= 285 && x < 355 && y >= 230 && y < 410) {
        // Vật cản màu đỏ rực cần xóa
        scene[o] = 225; scene[o + 1] = 20; scene[o + 2] = 20; scene[o + 3] = 255;
        mask[y * W + x] = 255;
      } else {
        scene[o] = r; scene[o + 1] = g; scene[o + 2] = b; scene[o + 3] = 255;
      }
    }
  }

  // Test Chế độ Xóa nhanh (LaMa)
  const fastOut = await inpaintRgbaBuffer({
    rgbaUint8: scene,
    maskUint8: mask,
    width: W,
    height: H,
    mode: 'fast',
    autoShadow: false,
    runModelPatch: realRunner
  });

  // Test Chế độ Xóa kỹ 2 lượt (LaMa + MI-GAN v2)
  const deepOut = await inpaintRgbaBuffer({
    rgbaUint8: scene,
    maskUint8: mask,
    width: W,
    height: H,
    mode: 'deep',
    deepBackend: 'hybrid-2pass',
    autoShadow: false,
    runModelPatch: realRunner
  });

  for (const [label, out] of [['FAST_LAMA', fastOut], ['DEEP_2PASS', deepOut]]) {
    let redChannelRemaining = 0;
    let totalErr = 0;
    let cnt = 0;
    for (let y = 240; y < 400; y++) {
      for (let x = 295; x < 345; x++) {
        const o = (y * W + x) * 4;
        assert(!Number.isNaN(out[o]), `${label}: không được NaN`);
        redChannelRemaining += Math.max(0, out[o] - out[o + 2]);
        totalErr += Math.abs(out[o] - cleanTruth[o]) + Math.abs(out[o + 1] - cleanTruth[o + 1]) + Math.abs(out[o + 2] - cleanTruth[o + 2]);
        cnt++;
      }
    }
    const mae = totalErr / (cnt * 3);
    console.log(`${label} -> MAE vs clean ground truth: ${mae.toFixed(2)} / 255`);
    assert(mae < 35, `${label} phải tái tạo lại nền kiến trúc chính xác (MAE=${mae.toFixed(2)})`);
    assert.equal(out[(20 * W + 20) * 4], scene[(20 * W + 20) * 4], `${label}: ngoài vùng mask phải nguyên vẹn 100%`);
  }

  await lamaSess.release();
  await miganSess.release();
}

// Nét cọ mỏng và rìa vùng chọn phải giữ đúng hình học, kể cả khi mask cho model được nới rộng.
{
  const width = 200, height = 160;
  const rgba = new Uint8ClampedArray(width * height * 4);
  const mask = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const index = y * width + x;
      const selected = (x >= 46 && x <= 51 && y >= 38 && y <= 91) || (x >= 90 && x <= 110 && y >= 55 && y <= 87);
      mask[index] = selected ? 255 : 0;
      rgba.set(selected ? [233, 10, 18, 255] : [30, 160, 218, 255], index * 4);
    }
  }

  let coarseCount = 0;
  let seamCount = 0;
  const output = await inpaintRgbaBuffer({
    rgbaUint8: rgba, maskUint8: mask, width, height, mode: 'deep', autoShadow: false,
    runModelPatch: async (kind, rgb, workMask) => {
      const activeCount = workMask.reduce((sum, value) => sum + value, 0);
      if (kind === 'lama') coarseCount += activeCount;
      if (kind === 'migan') {
        seamCount += activeCount;
        assert(!rgb.some((value, index) => index % 3 === 0 && value > 180), 'Refinement sees the first pass instead of the removed object');
      }
      const prediction = new Float32Array(rgb.length);
      for (let i = 0; i < prediction.length; i += 3) prediction.set([30, 160, 218], i);
      return prediction;
    }
  });
  assert(seamCount > 0 && seamCount < coarseCount);
  for (let p = 0; p < mask.length; p++) {
    const offset = p * 4;
    if (!mask[p]) {
      for (let c = 0; c < 4; c++) assert.equal(output[offset + c], rgba[offset + c]);
    } else {
      assert(output[offset] < 40, `Original object leaked at pixel ${p}`);
    }
  }
}

// Vùng lớn thử cả hai model. Nhiễu màu bão hòa từ Moebius không được ghi ra ảnh.
{
  const width = 240, height = 240;
  const rgba = new Uint8ClampedArray(width * height * 4);
  const mask = new Uint8Array(width * height);
  const background = [48, 147, 192];
  for (let p = 0; p < mask.length; p++) {
    const x = p % width, y = (p / width) | 0;
    mask[p] = x >= 72 && x < 168 && y >= 45 && y < 195 ? 255 : 0;
    rgba.set(mask[p] ? [25, 11, 5, 255] : [...background, 255], p * 4);
  }
  const models = [];
  let fellBack = false;
  const result = await inpaintRgbaBuffer({
    rgbaUint8: rgba, maskUint8: mask, width, height, mode: 'deep', deepBackend: 'moebius', autoShadow: false,
    onFallback: () => { fellBack = true; },
    runModelPatch: async (model, rgb, workMask) => {
      models.push(model);
      const prediction = new Float32Array(rgb);
      for (let i = 0; i < workMask.length; i++) {
        if (!workMask[i]) continue;
        const color = model === 'moebius' ? (i % 2 ? [255, 0, 120] : [0, 255, 0])
          : model === 'lama' ? [26, 48, 50] : background;
        prediction.set(color, i * 3);
      }
      return prediction;
    }
  });
  assert(fellBack);
  assert.deepEqual(models, ['moebius', 'lama', 'migan']);
  const center = (120 * width + 120) * 4;
  for (let c = 0; c < 3; c++) assert(Math.abs(result[center + c] - background[c]) <= 4);
  for (let p = 0; p < mask.length; p++) {
    if (!mask[p]) assert.deepEqual(result.subarray(p * 4, p * 4 + 4), rgba.subarray(p * 4, p * 4 + 4));
  }
}

// Phục hồi bằng dữ liệu ảnh gốc chỉ bên trong mask, qua phép source-atop của Canvas.
{
  const original = { pixels: [41, 63, 85, 107] };
  const result = { pixels: [12, 23, 34, 45] };
  const mask = { width: 4, height: 1, alpha: [0, 1, 0, 1] };
  const maskContext = {
    globalCompositeOperation: 'source-over',
    save() {},
    restore() { this.globalCompositeOperation = 'source-over'; },
    fillRect() { assert.equal(this.globalCompositeOperation, 'source-atop'); },
    drawImage(source, _x, _y, width, height) {
      assert.equal(this.globalCompositeOperation, 'source-atop');
      assert.deepEqual([width, height], [4, 1]);
      mask.pixels = source.pixels.map((value, i) => mask.alpha[i] ? value : null);
    }
  };
  mask.getContext = () => maskContext;
  result.getContext = () => ({
    drawImage(source) { result.pixels = result.pixels.map((value, i) => source.pixels[i] ?? value); }
  });
  assert.equal(restorePhotoCanvas(result, mask, original), result);
  assert.deepEqual(result.pixels, [12, 63, 34, 107]);
  assert.equal(maskContext.globalCompositeOperation, 'source-over');
}

console.log('ALL_INPAINT_CONTEXT_SHADOW_GRAIN_AND_ONNX_TESTS_PASSED');
