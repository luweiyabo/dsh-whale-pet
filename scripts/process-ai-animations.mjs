#!/usr/bin/env node
/**
 * 重新生成 4 个本项目自制（AI 生成）动作的透明动画资源。
 *
 * 问题背景（与上游 PC2005-cloud/dsh-pet 的差异排查结果）：
 *   - 上游动作资源共 88 个，与本仓库同名映射后哈希完全一致；
 *   - 以下 4 个动作只存在于本仓库 `materials/videos/`（由 AI 生成），
 *     它们的边缘有绿色描边残留、脚下阴影未抠净，且首尾帧不完全一致：
 *       arrival_wave（原地挥手打招呼）、attentive_listening（侧耳倾听）、
 *       target_point_run（预备姿势奔跑）、turn_into_ball（变成球）。
 *
 * 本脚本从 `materials/videos/*.mp4` 重新走完「绿幕抠像 → 归一化 → 循环收口 →
 * 转码 → 派生静态帧/GIF」，产物与现有 640×360 透明 WebM 资产规格一致：
 *   1. 抠像：AI 源视频的绿幕并非纯 #00FF00（实测约 RGB(97,134,112) 且带噪点/渐变），
 *      人物深色描边与绿幕之间还被压缩/生成糊成 2–4px 过渡带。若按颜色做软 alpha，
 *      这条过渡带会被保留成半透明灰绿/青色毛边（即“边缘模糊、没抠干净”）。
 *      因此这里只取「非绿色相」的实心轮廓：`keyAlpha > 0.98` 得二值遮罩；
 *      先沿背景一侧反复剥离受污染轮廓像素（绿溢色、低饱和灰青过渡色——它们会把
 *      高光/蕾丝边缘暴露成白灰色“毛边”），再做两遍 3×3 多数平滑收紧轮廓曲线，
 *      最后把残留的受污染轮廓像素替换成最近干净前景色（BFS 颜色传播，等价于手工
 *      抠像把深色描边铺到轮廓边），并丢弃无干净种子的孤立噪点。
 *      之后在 1280×720 原分辨率做预乘 alpha 盒式降采样，得到接近手工遮罩的
 *      1px 紧致抗锯齿边（与上游 `breathing` 等手工抠像动作一致）。
 *   2. 归一化：站立高度 266.67px（与上游 `normalize_step03.py` 的 900/1215 比例一致）、
 *      水平居中、脚底对齐 y≈330，与 `breathing` 等上游动作一致。
 *   3. 循环收口：首帧与末帧都使用 `materials/references/first-frame-transparent.png`
 *      （标准正面站立、手工抠好的参考 alpha；同样收紧为二值轮廓并做颜色传播），
 *      并向内做短交叉淡入/淡出，使第 0 帧与最后一帧逐像素相同，循环或切回待机不再跳变。
 *   4. 编码：VP9-alpha WebM 640×360 @24fps（241 帧/10.042s），
 *      并同步刷新 Safari 静态兜底 WebP 与 README 预览 GIF。
 *
 * 依赖：Node.js 22+ 与 ffmpeg（含 libvpx-vp9 / libwebp / gif）。
 *
 * 用法：
 *   node scripts/process-ai-animations.mjs
 *   node scripts/process-ai-animations.mjs --only=arrival_wave,turn_into_ball
 *   node scripts/process-ai-animations.mjs --out-dir=/tmp/preview
 */

import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const FFMPEG = process.env.FFMPEG || 'ffmpeg';
const FFPROBE = process.env.FFPROBE || 'ffprobe';

export const CANVAS_W = 640;
export const CANVAS_H = 360;
export const FPS = 24;

// 与上游 normalize_step03.py 的 2160×1215 母版一致：站立高 900 → 缩略图 640×360 下为
// 900 * 640 / 2160 = 266.667；脚底 y=1115 → 1115 * 360 / 1215 = 330.37（取底边 331）。
export const TARGET_STANDING_HEIGHT = 266.667;
export const TARGET_CENTER_X = 320;
export const TARGET_FEET_BOTTOM = 331;

// HSV 绿幕判定：绿色色相区间（含边界过渡）与饱和度/明度下限。
export const KEY = {
    hueIn: [92, 118],
    hueOut: [152, 176],
    satIn: [0.02, 0.09],
    valIn: [0.03, 0.12],
};

// 二值轮廓阈值：keyAlpha 越接近 1 越确定不是绿幕；只保留确定的前景，避免把
// 绿幕混色过渡带算进轮廓。低于该值的像素只在后续由预乘降采样产生抗锯齿 alpha。
export const MASK_THRESHOLD = 0.98;

// 轮廓外沿的“受污染过渡色”：绿幕与深描边混色后常呈低饱和灰青/灰绿，
// 或残留 G > max(R,B) 的绿溢色。这些像素不参与颜色采样，改用邻近干净前景色铺开。
export const HALO = {
    hue: [95, 235],
    satMax: 0.28,
    val: [0.32, 0.8],
};

// 轮廓平滑：剥离污染边后做两遍 3×3 多数滤波，去掉 1–2px 的毛刺/缺口，使边缘更接近手工曲线。
export const MASK_SMOOTH_PASSES = 2;

// 循环收口：开头 6 帧从参考首帧淡入，末尾 12 帧淡回参考首帧，最后 5 帧保持参考首帧，
// 使末帧与首帧逐像素相同，且循环/切回待机前有一段稳定站姿。
export const LOOP = { startFrames: 6, endFrames: 12, holdFrames: 5 };

export const ACTIONS = [
    {
        id: 'arrival_wave',
        category: 'clicks',
        source: 'materials/videos/原地挥手打招呼.mp4',
        label: '原地挥手打招呼',
    },
    {
        id: 'attentive_listening',
        category: 'daily',
        source: 'materials/videos/侧耳倾听.mp4',
        label: '侧耳倾听',
    },
    {
        id: 'target_point_run',
        category: 'moves',
        source: 'materials/videos/预备姿势奔跑.mp4',
        label: '预备姿势奔跑',
    },
    {
        id: 'turn_into_ball',
        category: 'drag',
        source: 'materials/videos/变成球.mp4',
        label: '变成球',
    },
];

export const REFERENCE_FRAME = 'materials/references/first-frame-transparent.png';

export function clamp(value, min = 0, max = 1) {
    return value < min ? min : value > max ? max : value;
}

export function smoothstep(edge0, edge1, value) {
    const t = clamp((value - edge0) / (edge1 - edge0));
    return t * t * (3 - 2 * t);
}

export function rgbToHsv(r, g, b) {
    const rn = r / 255;
    const gn = g / 255;
    const bn = b / 255;
    const max = Math.max(rn, gn, bn);
    const min = Math.min(rn, gn, bn);
    const delta = max - min;
    let hue = 0;
    if (delta > 0) {
        if (max === rn) hue = 60 * (((gn - bn) / delta) % 6);
        else if (max === gn) hue = 60 * ((bn - rn) / delta + 2);
        else hue = 60 * ((rn - gn) / delta + 4);
        if (hue < 0) hue += 360;
    }
    return [hue, max === 0 ? 0 : delta / max, max];
}

/**
 * 单像素抠像 alpha（0=透明，1=不透明）。
 * 绿色相 + 有一定饱和度/明度 → 背景透明；阴影同样是绿色相，因此一并归零。
 * 蓝/青/白/肤色等非绿色相保持不透明。
 */
export function keyAlpha(r, g, b) {
    const [hue, sat, val] = rgbToHsv(r, g, b);
    const hueFactor =
        smoothstep(KEY.hueIn[0], KEY.hueIn[1], hue) * (1 - smoothstep(KEY.hueOut[0], KEY.hueOut[1], hue));
    const satFactor = smoothstep(KEY.satIn[0], KEY.satIn[1], sat);
    const valFactor = smoothstep(KEY.valIn[0], KEY.valIn[1], val);
    return 1 - hueFactor * satFactor * valFactor;
}

/** 去掉绿色溢色：只压低超过 max(R,B) 的 G，不影响蓝色/暖色像素。 */
export function despillGreen(r, g, b) {
    const limit = Math.max(r, b);
    return g > limit ? [r, limit, b] : [r, g, b];
}

/** 是否为绿幕与深描边混合出的低饱和灰青/灰绿过渡色（不含高亮蕾丝与深色描边）。 */
export function isHaloLike(r, g, b) {
    const [hue, sat, val] = rgbToHsv(r, g, b);
    return (
        hue >= HALO.hue[0] &&
        hue <= HALO.hue[1] &&
        sat < HALO.satMax &&
        val >= HALO.val[0] &&
        val <= HALO.val[1]
    );
}

/** 轮廓像素颜色是否受绿幕污染：带绿溢色，或是灰青/灰绿过渡色。 */
export function isContaminated(r, g, b) {
    return g > Math.max(r, b) + 2 || isHaloLike(r, g, b);
}

/** RGB 原帧 → 二值前景遮罩（1=确定前景，0=绿幕/阴影/过渡带）。 */
export function maskFrame(rgb, width, height) {
    const pixels = width * height;
    const mask = new Uint8Array(pixels);
    for (let i = 0, p = 0; i < pixels; i += 1, p += 3) {
        mask[i] = keyAlpha(rgb[p], rgb[p + 1], rgb[p + 2]) > MASK_THRESHOLD ? 1 : 0;
    }
    return mask;
}

/**
 * 沿背景一侧反复剥离受污染轮廓像素：受污染像素可能是绿幕与深描边混出的灰青/灰绿色，
 * 也可能是被绿幕漂白的亮色；保留它们会把高光/蕾丝边缘暴露成白灰“毛边”，
 * 因此从与背景相邻的受污染像素开始做 4 邻域 BFS，依次移出遮罩。
 * 原地修改 mask，返回被剥离的像素数。
 */
export function peelContaminatedBoundary(rgb, mask, width, height) {
    const pixels = width * height;
    const dirty = new Uint8Array(pixels);
    for (let i = 0, p = 0; i < pixels; i += 1, p += 3) {
        if (mask[i] && isContaminated(rgb[p], rgb[p + 1], rgb[p + 2])) dirty[i] = 1;
    }
    const isBoundary = (idx) => {
        const x = idx % width;
        return (
            (x > 0 && !mask[idx - 1]) ||
            (x < width - 1 && !mask[idx + 1]) ||
            (idx >= width && !mask[idx - width]) ||
            (idx + width < pixels && !mask[idx + width])
        );
    };
    const queue = new Int32Array(pixels);
    const queued = new Uint8Array(pixels);
    let head = 0;
    let tail = 0;
    for (let i = 0; i < pixels; i += 1) {
        if (dirty[i] && mask[i] && isBoundary(i)) {
            queued[i] = 1;
            queue[tail] = i;
            tail += 1;
        }
    }
    let removed = 0;
    while (head < tail) {
        const idx = queue[head];
        head += 1;
        if (!mask[idx] || !dirty[idx] || !isBoundary(idx)) continue;
        mask[idx] = 0;
        removed += 1;
        const x = idx % width;
        const neighbors = [
            x > 0 ? idx - 1 : -1,
            x < width - 1 ? idx + 1 : -1,
            idx >= width ? idx - width : -1,
            idx + width < pixels ? idx + width : -1,
        ];
        for (let k = 0; k < 4; k += 1) {
            const nb = neighbors[k];
            if (nb < 0 || !mask[nb] || !dirty[nb] || queued[nb]) continue;
            queued[nb] = 1;
            queue[tail] = nb;
            tail += 1;
        }
    }
    return removed;
}

/**
 * 3×3 多数滤波（5/9 票）平滑二值遮罩轮廓，去除孤立毛刺与 1px 缺口；
 * 使用积分图做 O(1) 窗口求和，避免逐像素 9 邻域循环拖慢逐帧处理。
 */
export function smoothMaskMajority(mask, width, height, passes = MASK_SMOOTH_PASSES) {
    const pixels = width * height;
    let current = Uint8Array.from(mask);
    const stride = width + 1;
    const integral = new Int32Array(stride * (height + 1));
    let next = new Uint8Array(pixels);
    for (let pass = 0; pass < passes; pass += 1) {
        integral.fill(0);
        for (let y = 0; y < height; y += 1) {
            let rowSum = 0;
            const rowBase = y * width;
            const prevBase = y * stride;
            const curBase = (y + 1) * stride;
            for (let x = 0; x < width; x += 1) {
                rowSum += current[rowBase + x];
                integral[curBase + x + 1] = integral[prevBase + x + 1] + rowSum;
            }
        }
        for (let y = 0; y < height; y += 1) {
            const y0 = y > 0 ? y - 1 : 0;
            const y1 = y + 2 <= height ? y + 2 : height;
            const rowBase = y * width;
            for (let x = 0; x < width; x += 1) {
                const x0 = x > 0 ? x - 1 : 0;
                const x1 = x + 2 <= width ? x + 2 : width;
                const sum =
                    integral[y1 * stride + x1] -
                    integral[y0 * stride + x1] -
                    integral[y1 * stride + x0] +
                    integral[y0 * stride + x0];
                next[rowBase + x] = sum >= 5 ? 1 : 0;
            }
        }
        current = next;
        next = new Uint8Array(pixels);
    }
    return current;
}

/**
 * 轮廓颜色清理：保留干净前景像素原色，用 BFS 把最近的干净前景色铺到受污染轮廓像素上
 * （避免半透明灰绿/青色描边），并丢弃没有干净前景种子的孤立污染碎片。
 * 返回新的 RGB 画布（仅遮罩内像素有值）与清理后的遮罩（原地修改 mask）。
 */
export function propagateEdgeColors(rgb, mask, width, height) {
    const pixels = width * height;
    const out = new Uint8Array(pixels * 3);
    const assigned = new Uint8Array(pixels);
    const queue = new Int32Array(pixels);
    let head = 0;
    let tail = 0;
    for (let i = 0, p = 0; i < pixels; i += 1, p += 3) {
        if (!mask[i]) continue;
        const r = rgb[p];
        const g = rgb[p + 1];
        const b = rgb[p + 2];
        if (isContaminated(r, g, b)) continue;
        out[p] = r;
        out[p + 1] = g;
        out[p + 2] = b;
        assigned[i] = 1;
        queue[tail] = i;
        tail += 1;
    }
    while (head < tail) {
        const idx = queue[head];
        head += 1;
        const p = idx * 3;
        const r = out[p];
        const g = out[p + 1];
        const b = out[p + 2];
        const x = idx % width;
        const left = x > 0 ? idx - 1 : -1;
        const right = x < width - 1 ? idx + 1 : -1;
        const up = idx >= width ? idx - width : -1;
        const down = idx + width < pixels ? idx + width : -1;
        for (let k = 0; k < 4; k += 1) {
            const nb = k === 0 ? left : k === 1 ? right : k === 2 ? up : down;
            if (nb < 0 || !mask[nb] || assigned[nb]) continue;
            out[nb * 3] = r;
            out[nb * 3 + 1] = g;
            out[nb * 3 + 2] = b;
            assigned[nb] = 1;
            queue[tail] = nb;
            tail += 1;
        }
    }
    // 没有干净前景种子的连通块是孤立污染噪点，直接移出遮罩。
    for (let i = 0, p = 0; i < pixels; i += 1, p += 3) {
        if (!mask[i] || assigned[i]) continue;
        mask[i] = 0;
        out[p] = 0;
        out[p + 1] = 0;
        out[p + 2] = 0;
    }
    return out;
}

/** 从二值遮罩与已清理的前景 RGB 生成预乘 alpha 浮点帧（0..255 预乘 RGB + 0..1 alpha）。 */
function premulFromMask(mask, rgb, width, height) {
    const pixels = width * height;
    const premul = new Float32Array(pixels * 4);
    for (let i = 0, p = 0; i < pixels; i += 1, p += 3) {
        if (!mask[i]) continue;
        const out = i * 4;
        premul[out] = rgb[p];
        premul[out + 1] = rgb[p + 1];
        premul[out + 2] = rgb[p + 2];
        premul[out + 3] = 1;
    }
    return premul;
}

/** RGB 原帧 → 剥净毛边并平滑后的二值轮廓 + 颜色传播后的预乘帧。 */
export function extractCrispFrame(rgb, width, height) {
    const mask = maskFrame(rgb, width, height);
    peelContaminatedBoundary(rgb, mask, width, height);
    const smoothed = smoothMaskMajority(mask, width, height, MASK_SMOOTH_PASSES);
    const cleaned = propagateEdgeColors(rgb, smoothed, width, height);
    return { mask: smoothed, rgb: cleaned, premul: premulFromMask(smoothed, cleaned, width, height) };
}

/**
 * 第 index 帧（共 total 帧）在参考首帧 ref 与源帧 src 之间的混合权重，总和为 1。
 * index=0 与 index=total-1 都返回 { reference: 1, source: 0 }，保证首尾帧逐像素相同。
 */
export function loopFrameWeights(index, total, loop = LOOP) {
    if (total <= 1) return { reference: 1, source: 0 };
    if (index <= 0 || index >= total - 1) return { reference: 1, source: 0 };
    if (index < loop.startFrames) {
        const source = smoothstep(0, loop.startFrames, index);
        return { reference: 1 - source, source };
    }
    const hold = Math.min(loop.holdFrames || 0, total - 1);
    const holdStart = total - hold;
    if (index >= holdStart) return { reference: 1, source: 0 };
    const endStart = total - loop.endFrames;
    if (index >= endStart) {
        const rampEnd = holdStart - 1;
        const reference = smoothstep(endStart, rampEnd, index);
        return { reference, source: 1 - reference };
    }
    return { reference: 0, source: 1 };
}

function measureStanding(mask, width, height, threshold = 0.5) {
    const histogram = new Uint32Array(width);
    let minX = width;
    let maxX = -1;
    let minY = height;
    let maxY = -1;
    let count = 0;
    for (let y = 0; y < height; y += 1) {
        const row = y * width;
        for (let x = 0; x < width; x += 1) {
            if (mask[row + x] > threshold) {
                if (x < minX) minX = x;
                if (x > maxX) maxX = x;
                if (y < minY) minY = y;
                if (y > maxY) maxY = y;
                histogram[x] += 1;
                count += 1;
            }
        }
    }
    if (count === 0) throw new Error('抠像后没有不透明像素');
    const middle = (count + 1) / 2;
    let acc = 0;
    let medianX = 0;
    for (let x = 0; x < width; x += 1) {
        acc += histogram[x];
        if (acc >= middle) {
            medianX = x;
            break;
        }
    }
    return {
        height: maxY - minY + 1,
        maxY,
        medianX,
        minX,
        maxX,
        minY,
    };
}

function frameGeometry(standing) {
    const scale = TARGET_STANDING_HEIGHT / standing.height;
    return {
        scale,
        offsetX: TARGET_CENTER_X - (standing.medianX + 0.5) * scale,
        offsetY: TARGET_FEET_BOTTOM - (standing.maxY + 1) * scale,
    };
}

/** 为盒式降采样预计算每个目标像素覆盖的源像素及权重（落在源画幅外的部分按透明处理）。 */
function buildTaps(targetCount, sourceCount, scale, offset) {
    const taps = new Array(targetCount);
    for (let t = 0; t < targetCount; t += 1) {
        const s0 = (t - offset) / scale;
        const s1 = (t + 1 - offset) / scale;
        const width = s1 - s0;
        const start = Math.max(0, Math.floor(s0));
        const end = Math.min(sourceCount, Math.ceil(s1));
        const weights = [];
        let weightSum = 0;
        for (let s = start; s < end; s += 1) {
            const lo = Math.max(s, s0);
            const hi = Math.min(s + 1, s1);
            const w = (hi - lo) / width;
            if (w > 1e-6) {
                weights.push([s, w]);
                weightSum += w;
            }
        }
        taps[t] = { weights, weightSum };
    }
    return taps;
}

function resamplePremul(src, srcW, srcH, xTaps, yTaps, outW, outH) {
    const tmp = new Float32Array(srcH * outW * 4);
    for (let y = 0; y < srcH; y += 1) {
        const rowBase = y * srcW * 4;
        for (let tx = 0; tx < outW; tx += 1) {
            const weights = xTaps[tx].weights;
            let r = 0;
            let g = 0;
            let b = 0;
            let a = 0;
            for (let k = 0; k < weights.length; k += 1) {
                const idx = rowBase + weights[k][0] * 4;
                const w = weights[k][1];
                r += src[idx] * w;
                g += src[idx + 1] * w;
                b += src[idx + 2] * w;
                a += src[idx + 3] * w;
            }
            const outIdx = (y * outW + tx) * 4;
            tmp[outIdx] = r;
            tmp[outIdx + 1] = g;
            tmp[outIdx + 2] = b;
            tmp[outIdx + 3] = a;
        }
    }
    const out = new Float32Array(outH * outW * 4);
    for (let ty = 0; ty < outH; ty += 1) {
        const weights = yTaps[ty].weights;
        for (let tx = 0; tx < outW; tx += 1) {
            let r = 0;
            let g = 0;
            let b = 0;
            let a = 0;
            for (let k = 0; k < weights.length; k += 1) {
                const idx = (weights[k][0] * outW + tx) * 4;
                const w = weights[k][1];
                r += tmp[idx] * w;
                g += tmp[idx + 1] * w;
                b += tmp[idx + 2] * w;
                a += tmp[idx + 3] * w;
            }
            const outIdx = (ty * outW + tx) * 4;
            out[outIdx] = r;
            out[outIdx + 1] = g;
            out[outIdx + 2] = b;
            out[outIdx + 3] = a;
        }
    }
    return out;
}

/** 预乘浮点帧 → ffmpeg 需要的直通 RGBA 字节。 */
function premulToRgba(premul) {
    const out = Buffer.alloc((CANVAS_W * CANVAS_H * 4) | 0);
    for (let i = 0, p = 0; i < CANVAS_W * CANVAS_H; i += 1, p += 4) {
        const a = clamp(premul[p + 3], 0, 1);
        const alphaByte = Math.round(a * 255);
        if (alphaByte === 0) continue;
        out[p] = Math.round(clamp(premul[p] / a, 0, 255));
        out[p + 1] = Math.round(clamp(premul[p + 1] / a, 0, 255));
        out[p + 2] = Math.round(clamp(premul[p + 2] / a, 0, 255));
        out[p + 3] = alphaByte;
    }
    return out;
}

function probeVideo(file) {
    const result = spawnSync(
        FFPROBE,
        [
            '-v',
            'error',
            '-select_streams',
            'v:0',
            '-show_entries',
            'stream=width,height,nb_frames,r_frame_rate',
            '-of',
            'json',
            file,
        ],
        { encoding: 'utf8', maxBuffer: 4 * 1024 * 1024 }
    );
    if (result.status !== 0) throw new Error(`ffprobe 失败：${file}\n${result.stderr}`);
    const stream = JSON.parse(result.stdout).streams?.[0];
    if (!stream) throw new Error(`没有视频流：${file}`);
    const [num, den] = String(stream.r_frame_rate || '0/1')
        .split('/')
        .map(Number);
    return {
        width: stream.width,
        height: stream.height,
        frames: Number(stream.nb_frames) || 0,
        fps: den ? num / den : 0,
    };
}

function decodeRaw(file, args) {
    const result = spawnSync(FFMPEG, ['-v', 'error', '-i', file, ...args], {
        maxBuffer: 64 * 1024 * 1024,
    });
    if (result.status !== 0) throw new Error(`ffmpeg 解码失败：${file}\n${result.stderr}`);
    return result.stdout;
}

function loadReference() {
    const file = join(ROOT, REFERENCE_FRAME);
    const info = probeVideo(file);
    const rgba = decodeRaw(file, ['-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-']);
    const pixels = info.width * info.height;
    if (rgba.length < pixels * 4) throw new Error(`参考图尺寸不符：${file}`);
    const rgb = new Uint8Array(pixels * 3);
    const mask = new Uint8Array(pixels);
    for (let i = 0, p = 0; i < pixels; i += 1, p += 4) {
        rgb[i * 3] = rgba[p];
        rgb[i * 3 + 1] = rgba[p + 1];
        rgb[i * 3 + 2] = rgba[p + 2];
        // 手工参考 alpha 外沿带有一圈浅色半透明像素；取 50% 覆盖率收紧为清晰轮廓，
        // 再用下面的颜色传播把深色描边铺到边沿，避免灰白/灰绿毛边。
        mask[i] = rgba[p + 3] >= 128 ? 1 : 0;
    }
    peelContaminatedBoundary(rgb, mask, info.width, info.height);
    const smoothed = smoothMaskMajority(mask, info.width, info.height, MASK_SMOOTH_PASSES);
    const cleaned = propagateEdgeColors(rgb, smoothed, info.width, info.height);
    const standing = measureStanding(smoothed, info.width, info.height);
    const geometry = frameGeometry(standing);
    const xTaps = buildTaps(CANVAS_W, info.width, geometry.scale, geometry.offsetX);
    const yTaps = buildTaps(CANVAS_H, info.height, geometry.scale, geometry.offsetY);
    const premul = premulFromMask(smoothed, cleaned, info.width, info.height);
    const frame = resamplePremul(premul, info.width, info.height, xTaps, yTaps, CANVAS_W, CANVAS_H);
    return { frame, standing, geometry, info };
}

async function writeAll(stream, buffer, label) {
    if (!stream.write(buffer)) {
        await new Promise((resolveDrain, rejectDrain) => {
            const onDrain = () => {
                stream.off('error', onError);
                resolveDrain();
            };
            const onError = (error) => {
                stream.off('drain', onDrain);
                rejectDrain(new Error(`${label} 写入失败：${error.message}`));
            };
            stream.once('drain', onDrain);
            stream.once('error', onError);
        });
    }
}

function waitChild(child, label) {
    return new Promise((resolveExit, rejectExit) => {
        let stderr = '';
        if (child.stderr) child.stderr.on('data', (chunk) => (stderr += chunk));
        child.on('error', (error) => rejectExit(new Error(`${label} 启动失败：${error.message}`)));
        child.on('close', (code) => {
            if (code === 0) resolveExit();
            else rejectExit(new Error(`${label} 退出码 ${code}\n${stderr.trim()}`));
        });
        if (child.stdin) child.stdin.on('error', () => {});
    });
}

async function encodeGif(webm, gif) {
    mkdirSync(dirname(gif), { recursive: true });
    const args = [
        '-y',
        '-v',
        'error',
        '-c:v',
        'libvpx-vp9',
        '-i',
        webm,
        '-vf',
        'fps=5,scale=240:135:flags=lanczos,split[s0][s1];[s0]palettegen=reserve_transparent=1:stats_mode=full[p];[s1][p]paletteuse=alpha_threshold=128:dither=sierra2_4a',
        '-loop',
        '0',
        gif,
    ];
    const result = spawnSync(FFMPEG, args, { encoding: 'utf8' });
    if (result.status !== 0) throw new Error(`GIF 生成失败：${gif}\n${result.stderr}`);
}

async function encodeStaticWebp(rgba, webp) {
    mkdirSync(dirname(webp), { recursive: true });
    const encoder = spawn(
        FFMPEG,
        [
            '-y',
            '-v',
            'error',
            '-f',
            'rawvideo',
            '-pix_fmt',
            'rgba',
            '-s',
            `${CANVAS_W}x${CANVAS_H}`,
            '-i',
            '-',
            '-frames:v',
            '1',
            '-c:v',
            'libwebp',
            '-quality',
            '90',
            '-compression_level',
            '6',
            '-preset',
            'picture',
            webp,
        ],
        { stdio: ['pipe', 'ignore', 'pipe'] }
    );
    const done = waitChild(encoder, 'webp 编码器');
    encoder.stdin.end(rgba);
    await done;
}

function actionPaths(action, outDir) {
    return {
        webm: join(outDir, 'assets', 'thumb', action.category, `${action.id}.webm`),
        webp: join(outDir, 'assets', 'thumb', 'static', action.category, `${action.id}.webp`),
        gif: join(outDir, 'docs', 'images', 'actions', action.category, `${action.id}.gif`),
    };
}

async function processAction(action, reference, outDir) {
    const source = join(ROOT, action.source);
    const info = probeVideo(source);
    if (!info.frames) throw new Error(`无法读取总帧数：${source}`);
    if (info.width * info.height * 3 * info.frames > 0x7fffffff) {
        throw new Error(`源视频过大，超出 Buffer 可寻址范围：${source}`);
    }
    // 第 0 帧测站立几何（与上游 normalize_step03.py 的首尾站立帧一致）。
    const first = decodeRaw(source, ['-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']);
    if (first.length < info.width * info.height * 3) throw new Error(`首帧读取失败：${source}`);
    const standing = measureStanding(maskFrame(first, info.width, info.height), info.width, info.height);
    const geometry = frameGeometry(standing);
    const xTaps = buildTaps(CANVAS_W, info.width, geometry.scale, geometry.offsetX);
    const yTaps = buildTaps(CANVAS_H, info.height, geometry.scale, geometry.offsetY);

    const paths = actionPaths(action, outDir);
    mkdirSync(dirname(paths.webm), { recursive: true });

    const decoder = spawn(FFMPEG, ['-v', 'error', '-i', source, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], {
        stdio: ['ignore', 'pipe', 'pipe'],
    });
    const encoder = spawn(
        FFMPEG,
        [
            '-y',
            '-v',
            'error',
            '-f',
            'rawvideo',
            '-pix_fmt',
            'rgba',
            '-s',
            `${CANVAS_W}x${CANVAS_H}`,
            '-r',
            String(FPS),
            '-i',
            '-',
            '-c:v',
            'libvpx-vp9',
            '-pix_fmt',
            'yuva420p',
            '-crf',
            '26',
            '-b:v',
            '0',
            '-auto-alt-ref',
            '0',
            // 关闭前瞻/自适应量化：否则靠近末尾的 P 帧会积累明显偏色，
            // 使首尾帧虽然输入相同、解码后仍出现色差跳变。
            '-lag-in-frames',
            '0',
            '-aq-mode',
            '0',
            '-deadline',
            'good',
            '-cpu-used',
            '2',
            '-row-mt',
            '1',
            // 收口保持段逐帧强制关键帧：与首帧（关键帧）逐像素一致，
            // 否则 P 帧量化漂移会在最后一帧跳回参考帧时形成可见闪动。
            '-force_key_frames',
            `expr:gte(n,${info.frames - LOOP.holdFrames})`,
            '-an',
            paths.webm,
        ],
        { stdio: ['pipe', 'ignore', 'pipe'] }
    );
    let decoderError = '';
    if (decoder.stderr) decoder.stderr.on('data', (chunk) => (decoderError += chunk));
    const decoderDone = waitChild(decoder, '解码器');
    const encoderDone = waitChild(encoder, 'VP9 编码器');

    const frameBytes = info.width * info.height * 3;
    const buffer = Buffer.allocUnsafe(frameBytes);
    let filled = 0;
    let index = 0;
    let staticFrame = null;
    let lastFrame = null;
    let sourcePremul = null;
    let output = null;
    try {
        for await (const chunk of decoder.stdout) {
            let offset = 0;
            while (offset < chunk.length) {
                const take = Math.min(frameBytes - filled, chunk.length - offset);
                chunk.copy(buffer, filled, offset, offset + take);
                filled += take;
                offset += take;
                if (filled < frameBytes) continue;
                filled = 0;
                if (index >= info.frames) throw new Error(`源视频帧数超出 ffprobe 结果：${source}`);

                const weights = loopFrameWeights(index, info.frames, LOOP);
                if (weights.source > 0 || !sourcePremul) {
                    const keyed = extractCrispFrame(buffer, info.width, info.height);
                    sourcePremul =
                        weights.source > 0
                            ? resamplePremul(
                                  keyed.premul,
                                  info.width,
                                  info.height,
                                  xTaps,
                                  yTaps,
                                  CANVAS_W,
                                  CANVAS_H
                              )
                            : null;
                }
                if (weights.reference > 0) {
                    if (!output) output = new Float32Array(CANVAS_W * CANVAS_H * 4);
                    const ref = reference.frame;
                    const srcWeight = weights.source;
                    const refWeight = weights.reference;
                    for (let i = 0; i < output.length; i += 1) {
                        output[i] = ref[i] * refWeight + (sourcePremul ? sourcePremul[i] * srcWeight : 0);
                    }
                } else {
                    output = sourcePremul;
                }
                const rgba = premulToRgba(output);
                if (index === 0) staticFrame = rgba;
                lastFrame = rgba;
                await writeAll(encoder.stdin, rgba, 'VP9 编码器');
                index += 1;
            }
        }
        if (index !== info.frames)
            throw new Error(`解码帧数 ${index} 与 ffprobe 的 ${info.frames} 不一致：${source}`);
        encoder.stdin.end();
        await Promise.all([decoderDone, encoderDone]);
        if (decoderError.trim()) throw new Error(`解码器报告错误：${decoderError.trim()}`);
    } catch (error) {
        decoder.kill();
        encoder.kill();
        throw error;
    }

    await encodeStaticWebp(staticFrame, paths.webp);
    await encodeGif(paths.webm, paths.gif);

    const identical = staticFrame.equals(lastFrame);
    console.log(
        [
            `[${action.id}] ${action.label}`,
            `  源 ${info.width}x${info.height} ${info.frames} 帧 → 缩放 ${geometry.scale.toFixed(4)}`,
            `  首尾输入帧一致：${identical ? '是' : '否'}`,
            `  WebM ${statSync(paths.webm).size} B · WebP ${statSync(paths.webp).size} B · GIF ${statSync(paths.gif).size} B`,
        ].join('\n')
    );
}

async function main() {
    const args = process.argv.slice(2);
    const onlyArg = args.find((a) => a.startsWith('--only='));
    const outArg = args.find((a) => a.startsWith('--out-dir='));
    const only = onlyArg ? new Set(onlyArg.slice('--only='.length).split(',').filter(Boolean)) : null;
    const outDir = outArg ? resolve(outArg.slice('--out-dir='.length)) : ROOT;
    const selected = only ? ACTIONS.filter((a) => only.has(a.id)) : ACTIONS;
    if (only && selected.length !== only.size) {
        throw new Error(
            `未知动作 id：${[...only].filter((id) => !ACTIONS.some((a) => a.id === id)).join(', ')}`
        );
    }
    const reference = loadReference();
    console.log(
        `参考首帧：站立高 ${reference.standing.height}px，底边 y=${reference.standing.maxY}，` +
            `中位 x=${reference.standing.medianX} → 目标 ${CANVAS_W}x${CANVAS_H}`
    );
    for (const action of selected) {
        await processAction(action, reference, outDir);
    }
    console.log(`完成：${selected.length} 个动作${outDir === ROOT ? '' : ` → ${outDir}`}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    main().catch((error) => {
        console.error(error && error.stack ? error.stack : error);
        process.exitCode = 1;
    });
}
