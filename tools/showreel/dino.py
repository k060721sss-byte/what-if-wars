# 릴스 "공룡이 멸종한 진짜 이유": 촬영한 프레임(SRC) + 음악·효과음 → mp4
import json, os, sys, subprocess, glob
import numpy as np
SRC = os.environ.get('SRC', '/tmp/dino'); OUT = sys.argv[1]; SR = 48000; HERE = os.path.dirname(os.path.abspath(__file__)); SAMP = f'{HERE}/../../src/audio/samples'
BGM = '/mnt/project-files/shorts/bgm/battle-after-battle-48s.mp3'; ROAR = '/mnt/project-files/audio/new-units/dragon-roar-v1'
plan = json.load(open(f'{SRC}/reel.json')); N = plan[-1]['f0'] + plan[-1]['n']; T = {p['id']: p['f0'] / 60 for p in plan}; D = N / 60
def load(p, rate=1.0):
    return np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', p, '-af', f'aresample={SR},asetrate={int(SR * rate)},aresample={SR}', '-f', 'f32le', '-ac', '1', '-'], capture_output=True, check=True).stdout, 'f4').copy()
mix = np.zeros(int((D + 4) * SR)); mus = np.zeros_like(mix); rng = np.random.default_rng(3)
def add(x, t, g, b=None):
    b = mix if b is None else b; i = max(0, int(t * SR)); e = min(len(b), i + len(x)); b[i:e] += x[:e - i] * g
def fade(x, a=.005, z=.05):
    x = x.copy(); n = int(a * SR); m = int(z * SR); x[:n] *= np.linspace(0, 1, n); x[-m:] *= np.linspace(1, 0, m) ** 1.5; return x
def band(x, lo, hi):
    f = np.fft.rfftfreq(len(x), 1 / SR); X = np.fft.rfft(x); w = 1 / (1 + (lo / np.maximum(f, 1)) ** 6) / (1 + (f / hi) ** 6); return np.fft.irfft(X * w, len(x))
norm = lambda x: x / (abs(x).max() + 1e-9); tt = lambda d: np.arange(int(d * SR)) / SR; noise = lambda d: rng.standard_normal(int(d * SR))
def sweep(f0, f1, d, dec): t = tt(d); f = f1 + (f0 - f1) * np.exp(-t * 14); return np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * dec)
def ice(d=.5, n=26):   # 얼음 갈라짐: 짧은 잡음 조각 여러 개 (날카로운 고음은 뺌)
    x = np.zeros(int(d * SR))
    for _ in range(n): i = int(rng.random() ** 2 * d * .8 * SR); g = band(noise(.05), 700, 3200) * np.exp(-tt(.05) * 90); e = min(len(x), i + len(g)); x[i:e] += g[:e - i] * rng.uniform(.3, 1)
    return norm(x)
roar = norm(load(f'{ROAR}/roar_1.mp3', .84)); roar2 = norm(load(f'{ROAR}/roar_3.mp3', .76)); boom = norm(load(f'{SAMP}/grenade_boom.mp3', .7)); slam = norm(load(f'{SAMP}/ape_slam.mp3')); ram = norm(load(f'{SAMP}/rhino_ram.mp3')); step = norm(load(f'{SAMP}/rhino_step.mp3', .85)); call = norm(load(f'{SAMP}/mammoth_call_1.mp3'))
hit = norm(sweep(170, 48, .3, 13) + .25 * np.pad(band(noise(.05), 200, 2500) * np.exp(-tt(.05) * 80), (0, int(.3 * SR) - int(.05 * SR))) / 1.5)   # 자막이 꽂히는 '둥'
tick = norm(sweep(420, 210, .07, 60)); whoosh = lambda d: norm(band(noise(d), 250, 1600) * np.sin(np.pi * (np.arange(int(d * SR)) / (d * SR)) ** 1.6) ** 2)

# 음악: 센 구간 → 하늘이 붉어지면 끊김 → 대군이 드러날 때 다시 터짐 → 매머드에서 사라짐
b = load(BGM); cut = lambda a, z, fi=.004, fo=.05: fade(b[int(a * SR):int(z * SR)], fi, fo)
add(cut(14.13, 14.13 + T['look'] + .25, .004, .3), 0, .5, mus); drop = T['army'] + .22; add(cut(18.31, 18.31 + T['mammoth'] - drop + .5, .004, .7), drop, .62, mus)
# 1 강함
add(roar, 0, 1.0); add(hit, 0, .8); add(hit, .5, .5)
s = T['smash']; add(whoosh(.3), s - .15, .35)
for i in range(6): add(step, s + i * .2, .35)
s = T['herd']; add(whoosh(.25), s - .12, .35); add(roar2, s + .14, 1.05); add(roar, s + .22, .45); add(boom, s + .14, .4); add(whoosh(.25), s + .2, .3); add(hit, s + .36, .6)
# 2 두려움: 낮은 울림, 심장, 카운트다운, 다가오는 불덩이
s = T['look']; e = T['witch']; d = e - s; t = tt(d); add(band(noise(d), 30, 170) / .12 * (t / d) ** 1.8 * .22 + np.sin(2 * np.pi * (38 + 22 * (t / d) ** 2) * t) * .25 * (t / d), s, 1)
for i in range(3): add(tick, s + .42 + i * .05, .5)
add(norm(load(f'{ROAR}/roar_2.mp3', 1.18))[:int(.5 * SR)] * np.linspace(1, 0, int(.5 * SR)), s + .46, .3)
add(hit, s + .92, .5); add(hit, s + 1.02, .6)
k = s + .5
while k < e - .15: add(sweep(85, 42, .16, 20), k, .75); add(sweep(75, 40, .14, 22), k + .16, .5); k += .62 - .22 * (k - s) / d
s = T['fear']
for i in range(6): add(tick, s + .14 + i * .33, .5 + .06 * i)
x = noise(2.1); add(band(x, 200, 1500) / .25 * (tt(2.1) / 2.1) ** 3 * .5, s, 1)
# 3 쾅 → 정적 → 마녀
s = T['witch']; mix[int((s - .02) * SR):] = 0; add(boom, s, 1.3); add(sweep(120, 28, 1.3, 2.6), s, .9); add(hit, s + 1.0, .5); add(whoosh(.18), s + 1.24, .4); add(hit, s + 1.5, .8); add(whoosh(.3), s + 1.5, .15)
# 4 대군, 얼음
s = T['army']; add(whoosh(.8), s + .02, .5); add(boom, drop + .1, .5)
for i in range(12): add(tick, s + .25 + i * .055, .3)
add(hit, s + .97, .9); add(hit, s + 3.2, .6); add(hit, s + 3.32, .9); add(band(noise(2.6), 300, 1400) / .25 * np.sin(np.pi * tt(2.6) / 2.6) * .1, s + 2.2, 1)
last = {}
GAP = {'ice_shot': .09, 'ice_hit': .11, 'ice_burst': .16}
icebank = [ice(.35, 12) for _ in range(4)]; bigice = [ice(.8, 48) for _ in range(3)]; n = 0
for p in plan:
    for ev in json.load(open(f"{SRC}/{p['id']}/meta.json"))['sfx']:
        q = p['f0'] / 60 + ev['t']; a = ev['name']; n += 1
        if q - last.get(a, -9) < GAP.get(a, .04): continue
        last[a] = q
        if a == 'SLAM': add(slam, q - .1, .9); add(ram, q, .55)
        elif a == 'FREEZE': add(bigice[n % 3], q, .6); add(hit, q, .4)
        elif a == 'BREAK': add(bigice[0], q, .8); add(sweep(150, 50, .3, 12), q, .5)
        elif a == 'ice_shot': add(whoosh(.14), q, .16)
        elif a == 'ice_hit': add(icebank[n % 4], q, .22)
        elif a == 'ice_burst': add(icebank[n % 4], q, .38); add(sweep(180, 60, .2, 16), q, .3)
        elif a == 'mammoth_call_1': add(call, q, .75)
# 5 바람과 매머드
s = T['mammoth']; d = D - s + .3; t = tt(d); add(band(noise(d), 180, 700) / .16 * (.6 + .4 * np.sin(t * 1.9)) * np.minimum(1, t / .4) * .075, s, 1)
for i in range(4): add(step, s + .25 + i * .46, .5)
add(hit, s + 2.15, .45)
for q in (T['herd'] + .14,): i = int(q * SR); m = int(.9 * SR); mus[i:i + m] *= .45 + .55 * np.linspace(0, 1, m) ** 2
i = int(.9 * SR); mus[:i] *= .5 + .5 * np.linspace(0, 1, i) ** 2
o = np.tanh((mus + np.tanh(mix * .9) * .85) * .95)[:int(D * SR)]; o[-2400:] *= np.linspace(1, 0, 2400); o = np.repeat(o[:, None], 2, 1).astype('f4'); o.tofile('/tmp/dino.f32')
lst = '/tmp/dino.txt'; open(lst, 'w').write(''.join(f"file '{SRC}/{p['id']}/{i:05d}.jpg'\nduration {1 / 60:.8f}\n" for p in plan for i in range(p['n'])))
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-r', '60', '-i', lst, '-f', 'f32le', '-ac', '2', '-ar', str(SR), '-i', '/tmp/dino.f32', '-vf', 'scale=in_range=full:out_range=tv:out_color_matrix=bt709,format=yuv420p', '-r', '60', '-af', 'loudnorm=I=-14:TP=-1.5:LRA=11', '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-movflags', '+faststart', '-t', str(D), OUT], check=True); print(OUT, D, T)
