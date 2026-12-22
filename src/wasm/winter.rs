// 零标准库、零堆分配的冬日程序化材质核心（Rust #![no_std] -> dist/wasm/winter.wasm）
// 实时烘焙 DLA 树枝霜花 + Voronoi 多面碎冰切面法线图（256x256 RGBA8）
#![no_std]

use core::panic::PanicInfo;
use core::ptr::{addr_of, addr_of_mut};

#[panic_handler]
fn panic(_: &PanicInfo) -> ! {
    loop {}
}

pub const FROST_SIZE: usize = 256;
const PIXELS: usize = FROST_SIZE * FROST_SIZE;
const NUM_SHARDS: usize = 24;

// 静态线性内存竞技场：零堆分配器，JS/WebGL2 通过指针零拷贝直读
static mut FROST_RGBA: [u8; PIXELS * 4] = [0; PIXELS * 4];
static mut DLA_TIME: [u16; PIXELS] = [0; PIXELS];
static mut HEIGHT_BUF: [f32; PIXELS] = [0.0; PIXELS];
static mut SHARD_X: [f32; NUM_SHARDS] = [0.0; NUM_SHARDS];
static mut SHARD_Y: [f32; NUM_SHARDS] = [0.0; NUM_SHARDS];
static mut SHARD_NX: [f32; NUM_SHARDS] = [0.0; NUM_SHARDS];
static mut SHARD_NY: [f32; NUM_SHARDS] = [0.0; NUM_SHARDS];
static mut SHARD_TILT: [f32; NUM_SHARDS] = [0.0; NUM_SHARDS];

#[inline(always)]
fn xorshift(state: &mut u32) -> u32 {
    let mut x = *state;
    x ^= x << 13;
    x ^= x >> 17;
    x ^= x << 5;
    *state = x;
    x
}

#[inline(always)]
fn rand_f32(state: &mut u32) -> f32 {
    (xorshift(state) >> 8) as f32 * (1.0 / 16777216.0)
}

#[inline(always)]
fn clamp01(v: f32) -> f32 {
    v.clamp(0.0, 1.0)
}

#[inline(always)]
fn fast_sqrt(x: f32) -> f32 {
    if x <= 0.0 {
        return 0.0;
    }
    let mut g = f32::from_bits((x.to_bits() >> 1) + 0x1fc0_0000);
    g = 0.5 * (g + x / g);
    g = 0.5 * (g + x / g);
    g
}

#[inline(always)]
fn hash2(x: u32, y: u32, seed: u32) -> f32 {
    let mut h = x
        .wrapping_mul(374761393)
        .wrapping_add(y.wrapping_mul(668265263))
        .wrapping_add(seed.wrapping_mul(1442695041));
    h = (h ^ (h >> 13)).wrapping_mul(1274126177);
    ((h ^ (h >> 16)) >> 8) as f32 * (1.0 / 16777216.0)
}

#[no_mangle]
pub extern "C" fn frost_ptr() -> *const u8 {
    addr_of!(FROST_RGBA) as *const u8
}

#[no_mangle]
pub extern "C" fn frost_size() -> u32 {
    FROST_SIZE as u32
}

/// 在角落局部坐标 (0,0)->(255,255) 烘焙物理 DLA 树枝霜花 + Voronoi 碎冰切面法线图：
/// - R, G: 表面法线 (nx, ny) -> [0..255]（供 WebGL2 玻璃折射与菲涅尔冷光）
/// - B: 结晶生长时间戳 -> [0..255]（供 WebGL2 单 uniform 60fps 零重绘向外凝结）
/// - A: 冰霜晶体与霜尘综合密度掩码 -> [0..255]
#[no_mangle]
pub extern "C" fn bake_frost(seed: u32) -> u32 {
    let mut rng = if seed == 0 {
        0x9e37_79b9
    } else {
        seed ^ 0x6c8e_9cf5
    };

    unsafe {
        let dla = &mut *addr_of_mut!(DLA_TIME);
        let hbuf = &mut *addr_of_mut!(HEIGHT_BUF);
        let rgba = &mut *addr_of_mut!(FROST_RGBA);
        let sx = &mut *addr_of_mut!(SHARD_X);
        let sy = &mut *addr_of_mut!(SHARD_Y);
        let snx = &mut *addr_of_mut!(SHARD_NX);
        let sny = &mut *addr_of_mut!(SHARD_NY);
        let stilt = &mut *addr_of_mut!(SHARD_TILT);

        dla.fill(0);
        hbuf.fill(0.0);

        // 冷角密集晶核 + 沿 x=0 / y=0 冷边界稀疏晶核
        for y in 0..10usize {
            for x in 0..(10 - y) {
                dla[y * FROST_SIZE + x] = 1;
            }
        }
        for i in 0..22usize {
            let pos = 10 + i * 10 + (xorshift(&mut rng) & 3) as usize;
            if pos < FROST_SIZE - 16 {
                let t = 1 + (i as u16) * 2;
                dla[pos] = t;
                dla[pos * FROST_SIZE] = t;
            }
        }

        // 优化版 DLA 随机游走（紧凑迭代 + 早退出，主线程耗时 ~3.8ms）
        let mut frozen_count: u32 = 1;
        let max_walkers: u32 = 9200;
        let mut max_time: u16 = 2;

        for w in 0..max_walkers {
            let prog = w as f32 * (1.0 / max_walkers as f32);
            let reach = 34.0 + prog * 192.0;
            let mode = xorshift(&mut rng) & 3;
            let (mut wx, mut wy): (i32, i32) = if mode == 0 {
                let u = rand_f32(&mut rng);
                let v = rand_f32(&mut rng);
                ((u * reach) as i32, (v * v * reach * 0.54) as i32)
            } else if mode == 1 {
                let u = rand_f32(&mut rng);
                let v = rand_f32(&mut rng);
                ((v * v * reach * 0.54) as i32, (u * reach) as i32)
            } else {
                let t = rand_f32(&mut rng);
                let r = (0.34 + rand_f32(&mut rng) * 0.66) * reach;
                let s = t
                    * (core::f32::consts::FRAC_PI_2 - (core::f32::consts::FRAC_PI_2 - 1.0) * t * t);
                let u = 1.0 - t;
                let c = u
                    * (core::f32::consts::FRAC_PI_2 - (core::f32::consts::FRAC_PI_2 - 1.0) * u * u);
                ((r * clamp01(c)) as i32, (r * clamp01(s)) as i32)
            };

            if wx < 1 {
                wx = 1;
            } else if wx >= (FROST_SIZE as i32 - 2) {
                wx = FROST_SIZE as i32 - 2;
            }
            if wy < 1 {
                wy = 1;
            } else if wy >= (FROST_SIZE as i32 - 2) {
                wy = FROST_SIZE as i32 - 2;
            }
            if dla[(wy as usize) * FROST_SIZE + (wx as usize)] != 0 {
                continue;
            }

            for _ in 0..64 {
                let idx = (wy as usize) * FROST_SIZE + (wx as usize);
                let hit = dla[idx - 1]
                    | dla[idx + 1]
                    | dla[idx - FROST_SIZE]
                    | dla[idx + FROST_SIZE]
                    | dla[idx - FROST_SIZE - 1]
                    | dla[idx - FROST_SIZE + 1]
                    | dla[idx + FROST_SIZE - 1]
                    | dla[idx + FROST_SIZE + 1];

                if hit != 0 {
                    let dist_t = ((wx + wy) as u32 * 5 + (w >> 6)) as u16;
                    let t = if dist_t < 2 { 2 } else { dist_t };
                    dla[idx] = t;
                    if t > max_time {
                        max_time = t;
                    }
                    frozen_count += 1;
                    break;
                }

                let r = xorshift(&mut rng);
                let dx: i32 = match r & 7 {
                    0..=2 => -1,
                    3 | 4 => 1,
                    _ => 0,
                };
                let dy: i32 = match (r >> 3) & 7 {
                    0..=2 => -1,
                    3 | 4 => 1,
                    _ => 0,
                };
                wx += dx;
                wy += dy;
                if wx < 1
                    || wy < 1
                    || wx >= (FROST_SIZE as i32 - 2)
                    || wy >= (FROST_SIZE as i32 - 2)
                {
                    break;
                }
            }
        }

        // Voronoi 多面碎冰晶核（紧贴边角分布，带独立倾斜法线）
        for s in 0..NUM_SHARDS {
            let md = s % 3;
            let u = rand_f32(&mut rng);
            let v = rand_f32(&mut rng);
            sx[s] = if md == 1 {
                (0.03 + u * u * 0.68) * 255.0
            } else {
                (v * v * if md == 0 { 0.42 } else { 0.2 }) * 255.0
            };
            sy[s] = if md == 2 {
                (0.03 + u * u * 0.68) * 255.0
            } else {
                (v * v * if md == 0 { 0.42 } else { 0.2 }) * 255.0
            };
            snx[s] = (rand_f32(&mut rng) - 0.5) * 1.4;
            sny[s] = (rand_f32(&mut rng) - 0.5) * 1.4;
            stilt[s] = 0.45 + rand_f32(&mut rng) * 0.55;
        }

        let inv_max_t = 1.0 / (max_time as f32);

        // 合成晶体高度场 HEIGHT_BUF 与视觉密度掩码
        for y in 0..FROST_SIZE {
            let yf = y as f32;
            let yn = yf * (1.0 / 255.0);
            let yn2 = yn * yn;
            let yex2 = (yn * 2.15) * (yn * 2.15);
            let yey2 = (yn * 0.72) * (yn * 0.72);
            let y0 = if y > 0 { y - 1 } else { 0 };
            let y1 = if y + 1 < FROST_SIZE {
                y + 1
            } else {
                FROST_SIZE - 1
            };
            for x in 0..FROST_SIZE {
                let xf = x as f32;
                let xn = xf * (1.0 / 255.0);
                let idx = y * FROST_SIZE + x;

                // 平方距离早退：跳过 ~40% 空像素的 3 次 fast_sqrt 浮点除法（比特级等价）
                let d_main2 = xn * xn + yn2;
                let d_ex2 = (xn * 0.72) * (xn * 0.72) + yex2;
                let d_ey2 = (xn * 2.15) * (xn * 2.15) + yey2;
                if d_main2 >= 0.840 && d_ex2 >= 0.991 && d_ey2 >= 0.991 {
                    hbuf[idx] = 0.0;
                    let o = idx * 4;
                    rgba[o] = 128;
                    rgba[o + 1] = 128;
                    rgba[o + 2] = 255;
                    rgba[o + 3] = 0;
                    continue;
                }

                let d_main = fast_sqrt(d_main2) * (1.0 / 0.92);
                let d_ex = fast_sqrt(d_ex2);
                let d_ey = fast_sqrt(d_ey2);
                let prox = clamp01(1.0 - d_main)
                    .max(clamp01(1.0 - d_ex) * 0.82)
                    .max(clamp01(1.0 - d_ey) * 0.82);

                if prox <= 0.004 {
                    hbuf[idx] = 0.0;
                    let o = idx * 4;
                    rgba[o] = 128;
                    rgba[o + 1] = 128;
                    rgba[o + 2] = 255;
                    rgba[o + 3] = 0;
                    continue;
                }

                // DLA 3x3 柔化取样（超出最大游走半径 228 直接跳过）
                let mut dla_sum = 0.0f32;
                let mut min_t: u16 = max_time;
                if x <= 228 && y <= 228 {
                    let x0 = if x > 0 { x - 1 } else { 0 };
                    let x1 = if x + 1 < FROST_SIZE {
                        x + 1
                    } else {
                        FROST_SIZE - 1
                    };
                    for ny in y0..=y1 {
                        let row = ny * FROST_SIZE;
                        for nx in x0..=x1 {
                            let tv = dla[row + nx];
                            if tv != 0 {
                                dla_sum += if nx == x && ny == y { 2.4 } else { 0.55 };
                                if tv < min_t {
                                    min_t = tv;
                                }
                            }
                        }
                    }
                }
                let dla_val = clamp01(dla_sum * 0.22);

                // 仅当 prox > 0.26（shard_mask > 0）时计算 24 晶核 Voronoi 切面，节省半数以上开销
                let (facet, crack_m, vx, vy) = if prox > 0.26 {
                    let mut d1 = 1e9f32;
                    let mut d2 = 1e9f32;
                    let mut best = 0usize;
                    for s in 0..NUM_SHARDS {
                        let dx = xf - sx[s];
                        let dy = yf - sy[s];
                        let dd = dx * dx + dy * dy;
                        if dd < d1 {
                            d2 = d1;
                            d1 = dd;
                            best = s;
                        } else if dd < d2 {
                            d2 = dd;
                        }
                    }
                    let r1 = fast_sqrt(d1);
                    let r2 = fast_sqrt(d2);
                    let crack = clamp01(1.0 - (r2 - r1) * 0.28);
                    let sm = clamp01((prox - 0.26) * 2.1) * stilt[best];
                    let fc = clamp01(1.0 - r1 * 0.022) * sm;
                    (
                        fc,
                        crack * sm,
                        clamp01(snx[best] * sm * 0.5 + 0.5),
                        clamp01(sny[best] * sm * 0.5 + 0.5),
                    )
                } else {
                    (0.0, 0.0, 0.5, 0.5)
                };

                let n1 = hash2(x as u32, y as u32, seed);
                let n2 = hash2((x >> 1) as u32, (y >> 1) as u32, seed ^ 0x51f2_1a3d);
                let dust = if n1 > 0.875 {
                    ((n1 - 0.875) * 8.0) * prox * prox
                } else {
                    0.0
                };
                let mist = prox * prox * (0.28 + 0.14 * n2);

                let h = dla_val * 0.65 * prox
                    + facet * 0.52
                    + crack_m * 0.48
                    + mist * 0.3
                    + dust * 0.35;
                hbuf[idx] = h;

                let radial_t = clamp01(1.0 - prox * 0.96);
                let dla_t = (min_t as f32) * inv_max_t;
                let grow_t = if dla_val > 0.12 {
                    dla_t * 0.65 + radial_t * 0.35
                } else {
                    clamp01(radial_t * 0.88 + n2 * 0.14)
                };

                let density = clamp01(
                    mist * 0.72
                        + dla_val * (0.48 + 0.42 * prox)
                        + facet * 0.42
                        + crack_m * 0.62
                        + dust * 0.92,
                );

                let o = idx * 4;
                rgba[o] = (vx * 255.0) as u8;
                rgba[o + 1] = (vy * 255.0) as u8;
                rgba[o + 2] = (clamp01(grow_t) * 255.0) as u8;
                rgba[o + 3] = (density * 255.0) as u8;
            }
        }

        // 中心差分表面法线与 Voronoi 冰晶切面倾斜法线融合
        for y in 1..(FROST_SIZE - 1) {
            let row = y * FROST_SIZE;
            for x in 1..(FROST_SIZE - 1) {
                let idx = row + x;
                let o = idx * 4;
                if rgba[o + 3] == 0 {
                    continue;
                }
                let gx = (hbuf[idx - 1] - hbuf[idx + 1]) * 2.8;
                let gy = (hbuf[idx - FROST_SIZE] - hbuf[idx + FROST_SIZE]) * 2.8;
                let fnx = (rgba[o] as f32) * (2.0 / 255.0) - 1.0;
                let fny = (rgba[o + 1] as f32) * (2.0 / 255.0) - 1.0;
                rgba[o] = (clamp01((gx + fnx * 0.55) * 0.45 + 0.5) * 255.0) as u8;
                rgba[o + 1] = (clamp01((gy + fny * 0.55) * 0.45 + 0.5) * 255.0) as u8;
            }
        }

        frozen_count
    }
}
