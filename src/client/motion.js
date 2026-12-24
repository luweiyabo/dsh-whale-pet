/**
 * 桌宠的运动/命中几何与参数：纯函数 + 常量，不依赖 React、DOM 或宿主。
 *
 * index.js 只做装配、whale-pet.js 只做交互与渲染；这里的数值与数学可以被
 * Node 单测直接覆盖（碰撞边界、惯性速度、悬停镜像）。
 */
import { CANVAS_W, CANVAS_H, HIT_BOX } from './animations.js';

// 动画 id：运行时内部与资源文件名保持一致
export const IDLE = 'breathing';
export const TURN = 'looking_around';
export const TARGET_MOVE_ANIM = 'target_point_run';
export const GREET_ANIM = 'arrival_wave';
export const DRAG = 'dragged_in_midair';
export const FLING = 'turn_into_ball';
// 变成球动画的四个阶段（秒，对应 turn_into_ball.webm 的实际时间轴）：
// 开头 0~0.8s 是站立生气，0.8~2s 蹲下蜷缩成球，2~5.5s 球体旋转，
// 5.5~10s 起立、叉腰傲娇后恢复站立。拖拽抛动按这些节点与物理滑行对齐。
export const FLING_FORM_START_SEC = 0.8; // 蹲下变球段起点（跳过开头站立）
export const FLING_START_SEC = 2; // 球体旋转段起点
export const FLING_STANDUP_SEC = 5.5; // 旋转结束、起立恢复段起点
export const FLING_FORM_RATE = 2; // 变球段加速播放，球在滑行初期成型
export const FLING_SPIN_RATE_MIN = 0.4; // 旋转段最低播放倍速
export const FLING_SPIN_RATE_MAX = 1.5; // 旋转段最高播放倍速
export const FLING_SPIN_SPEED_REF = 0.8; // px/ms → 旋转倍速 1 的参考速度
export const WALK_ANIM = TARGET_MOVE_ANIM;
export const RUN_ANIM = TARGET_MOVE_ANIM;
export const RUN_DISTANCE_PX = 400;
export const DOUBLE_ANIM = 'blue_whale_appears';

// 移动参数
export const MOVE_MIN_PX = 60; // 单次移动最短距离（px）
export const MOVE_MAX_PX = 240; // 单次移动最长距离（px）
export const MOVE_MARGIN = 20; // 屏幕边缘安全边距（px）
export const MOVE_LEAD_SEC = 2; // 动画开头 2s 是“准备动作”，位置不动
export const MOVE_TAIL_SEC = 2; // 动画结尾 2s 是“收尾动作”，位置不动
export const MOVE_FALLBACK_DURATION = 10.09; // 取不到动画时长时的兜底
export const CLICK_MOVE_MIN_PX = 24; // 目标点距离当前中心小于此值则不移动

// 交互增强参数
export const DOUBLE_CLICK_MS = 320;
export const FOLLOW_CHANCE = 0.5;
export const FOLLOW_MIN_PX = 120;
export const FOLLOW_STOP_PX = 80;
export const INERTIA_MIN_SPEED = 1.2;
export const INERTIA_TAU = 700;
export const INERTIA_STOP_SPEED = 0.015;
export const BOUNCE_RESTITUTION = 0.78;
export const BOUNCE_TANGENTIAL = 0.97;
export const BOUNCE_MIN_SPEED = 0.12;
export const BOUNCE_SQUASH_MIN = 0.35;
export const GROUND_FRICTION_TAU = 1800;
export const COAST_STRETCH_MAX = 0.12;

// 含画内文字的动画不能做整层水平镜像，否则文字会反向。
export const NON_MIRRORED_ANIMS = new Set([
    'deep_thought',
    'quick_nap',
    'writing_the_fu_character',
    'yeah_what_should_we_eat',
]);

export const animFacingTransform = (anim, facing) =>
    facing === 'right' && !NON_MIRRORED_ANIMS.has(anim) ? 'scaleX(-1)' : '';

// 点击位置分类：命中框内纵向比例 → 区序（0=上1/3头 1=中1/3身 2=下1/3尾）
export function clickZoneIndex(frac) {
    return frac < 1 / 3 ? 0 : frac < 2 / 3 ? 1 : 2;
}

// 旋转节奏：球体旋转的播放倍速随物理速度衰减（松手时快、滑行变慢时慢）。
export function flingSpinRate(speed) {
    var v = Number.isFinite(speed) && speed > 0 ? speed : 0;
    return Math.min(FLING_SPIN_RATE_MAX, Math.max(FLING_SPIN_RATE_MIN, v / FLING_SPIN_SPEED_REF));
}

// 拖拽惯性：由最近拖拽采样估算松手速度（px/ms）。只看 ~120ms 窗口。
export function estimateVelocity(samples, now) {
    if (!samples || samples.length < 2) return null;
    var last = samples[samples.length - 1];
    var tNow = now === undefined ? last.t : now;
    var first = null;
    for (var i = samples.length - 1; i >= 0; i--) {
        if (tNow - samples[i].t > 120) break;
        first = samples[i];
    }
    if (!first || first === last) return null;
    var dt = last.t - first.t;
    if (dt <= 0) return null;
    var vx = (last.x - first.x) / dt;
    var vy = (last.y - first.y) / dt;
    return { vx: vx, vy: vy, speed: Math.hypot(vx, vy) };
}

// 惯性碰撞使用人物框而非 16:9 视频舞台。返回值仍以舞台中心为坐标。
export function characterCollisionBounds(viewW, viewH, petSize) {
    var petHeight = (petSize * CANVAS_H) / CANVAS_W;
    var charLeft = (HIT_BOX.x0 / CANVAS_W) * petSize;
    var charRight = (HIT_BOX.x1 / CANVAS_W) * petSize;
    var charTop = (HIT_BOX.y0 / CANVAS_H) * petHeight;
    var charBottom = (HIT_BOX.y1 / CANVAS_H) * petHeight;
    return {
        minX: petSize / 2 - charLeft,
        maxX: viewW + petSize / 2 - charRight,
        minY: petHeight / 2 - charTop,
        maxY: viewH + petHeight / 2 - charBottom,
    };
}

export const randomInt = (min, max) => Math.floor(min + Math.random() * (max - min));
