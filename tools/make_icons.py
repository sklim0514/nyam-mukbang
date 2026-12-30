"""앱 아이콘 만들기: 게임 파일 안의 주인공·피자 그림을 그대로 써서 크롬으로 그린 뒤 PNG로 자른다.
쓰는 법: python3 make_icons.py <게임 폴더> <임시 폴더> [보기용이면 preview]"""
import sys, os, subprocess, pathlib
from PIL import Image, ImageDraw

game, tmp = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2])
preview = len(sys.argv) > 3
CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
N = 1024

s = (game / 'index.html').read_text(encoding='utf-8')
tail = "})();\n</script>"
assert s.count(tail) == 1
MAKER = r"""
/* ---- 아이콘 그리기 (임시 파일에서만) ---- */
;(() => {
  const mode = (location.hash || '#any').slice(1);
  const av = drawAvatar(fresh().av).replace('data-m="smile"', 'data-m="chew"');
  const pz = foodSVG({ kind: 'pizza', variant: 'pepperoni', bites: 5 });
  const st = document.createElement('style');
  st.textContent = `
    html,body{background:transparent !important;background-image:none !important}
    body>*:not(#icon-make){display:none !important}
    #icon-make{position:fixed;left:0;top:0;width:1024px;height:1024px;overflow:hidden;z-index:99999}
    #icon-make *{animation:none !important;transition:none !important}
    #icon-make .bg{position:absolute;inset:0;overflow:hidden;background:#FFD23F;
      background-image:radial-gradient(circle,rgba(255,255,255,.55) 21px,transparent 23px);background-size:170px 170px;background-position:42px 30px}
    #icon-make svg{position:absolute;display:block;overflow:visible}
    #icon-make .me{left:150px;top:150px;width:900px;height:945px}
    #icon-make .pz{left:24px;top:610px;width:390px;height:390px;transform:rotate(-14deg);filter:drop-shadow(0 12px 0 rgba(43,33,64,.9))}
    /* 그냥 아이콘: 둥근 네모 스티커 모양 (모서리는 투명) */
    #icon-make[data-mode="any"] .bg{inset:20px;border:22px solid #2B2140;border-radius:216px}
    #icon-make[data-mode="any"] .me{left:128px;top:118px}
    #icon-make[data-mode="any"] .pz{left:6px;top:566px;width:380px;height:380px}
    /* 안드로이드용: 어떤 모양으로 잘려도 얼굴이 남게 가운데로 모은다 */
    #icon-make[data-mode="maskable"] .me{left:202px;top:262px;width:740px;height:777px}
    #icon-make[data-mode="maskable"] .pz{left:200px;top:640px;width:236px;height:236px}
  `;
  document.head.appendChild(st);
  const box = document.createElement('div'); box.id = 'icon-make'; box.dataset.mode = mode;
  box.innerHTML = `<div class="bg">${av.replace('<svg class="av"', '<svg class="av me"')}${pz.replace('<svg', '<svg class="pz"')}</div>`;
  document.body.appendChild(box);
})();
"""
page = tmp / 'icon-maker.html'
page.write_text(s.replace(tail, MAKER + tail), encoding='utf-8')

def shot(mode):
    out = tmp / f'icon-{mode}-raw.png'
    if out.exists(): out.unlink()
    r = subprocess.run([CHROME, '--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1',
        '--default-background-color=00000000', f'--user-data-dir={tmp}/chrome-profile', '--no-first-run', '--no-default-browser-check',
        '--window-size=1200,1300', '--virtual-time-budget=4000', f'--screenshot={out}', page.as_uri() + '#' + mode],
        capture_output=True, text=True, timeout=120)
    assert out.exists(), r.stderr[-800:]
    im = Image.open(out).convert('RGBA')
    assert im.size[0] >= N and im.size[1] >= N, im.size
    return im.crop((0, 0, N, N))

def flat(im):   # 투명한 곳이 남아 있으면 안 되는 아이콘 확인
    lo, hi = im.getchannel('A').getextrema(); assert lo == 255, ('alpha', lo, hi)
    return im.convert('RGB')

any_, mask, apple = shot('any'), shot('maskable'), shot('apple')
if preview:
    # 한눈에 보기: 그냥 / 안드로이드(원으로 잘린 모습과 안전 구역) / 아이폰(둥근 네모로 잘린 모습) / 작은 크기
    W = Image.new('RGB', (N * 3 // 2 + 40, N // 2 + 150), '#888')
    a = any_.resize((N // 2, N // 2), Image.LANCZOS); W.paste(a, (10, 10), a)
    m = mask.resize((N // 2, N // 2), Image.LANCZOS); c = Image.new('L', m.size, 0); ImageDraw.Draw(c).ellipse((0, 0, 511, 511), fill=255)
    W.paste(m, (N // 2 + 20, 10), c); ImageDraw.Draw(W).ellipse((N // 2 + 20 + 51, 10 + 51, N // 2 + 20 + 460, 10 + 460), outline='#f0f', width=2)
    p = apple.resize((N // 2, N // 2), Image.LANCZOS); c = Image.new('L', p.size, 0); ImageDraw.Draw(c).rounded_rectangle((0, 0, 511, 511), radius=114, fill=255)
    W.paste(p, (N + 30, 10), c)
    x = 10
    for im, sz in ((any_, 96), (any_, 48), (any_, 32), (mask, 96), (mask, 48), (apple, 60)):
        t = im.resize((sz, sz), Image.LANCZOS); W.paste(t, (x, N // 2 + 30), t); x += sz + 20
    W.save(tmp / 'icon-preview.png'); print('preview:', tmp / 'icon-preview.png')
else:
    out = game / 'icons'; out.mkdir(exist_ok=True)
    any_.resize((512, 512), Image.LANCZOS).save(out / 'icon-512.png', optimize=True)
    any_.resize((192, 192), Image.LANCZOS).save(out / 'icon-192.png', optimize=True)
    flat(mask).resize((512, 512), Image.LANCZOS).save(out / 'icon-maskable-512.png', optimize=True)
    flat(apple).resize((180, 180), Image.LANCZOS).save(out / 'apple-touch-icon.png', optimize=True)
    for f in sorted(out.iterdir()): print(f.name, Image.open(f).size, Image.open(f).mode, f.stat().st_size)
