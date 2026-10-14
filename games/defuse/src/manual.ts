import './manual.css';
import { decodeCode, encodeCode, formatCode } from './core';
import { makeRulebook, wireRuleText, buttonRuleText, VERSION_NAME, STRIP_COLORS, PAD_COLORS, Rulebook } from './rules';

const $ = (id: string) => document.getElementById(id)!;
const PAD_DOT: Record<string, string> = { 红: '#d8413a', 蓝: '#2f6fd6', 绿: '#2fa84f', 黄: '#e9b928' };
const dot = (c: string) => `<span class="dot" style="--c:${PAD_DOT[c]}"></span>${c}`;

function render(book: Rulebook, code: string | null) {
  $('versionBar').innerHTML = code
    ? `这一局：开局码 <b class="mono">${formatCode(code)}</b> · 规则 <b>${VERSION_NAME(book.version)}</b>`
    : `还没输入开局码，下面是<b>标准版</b>规则。让拆弹手把屏幕上的开局码念给你，或者直接扫他屏幕上的二维码。`;
  const wires = [3, 4, 5, 6].map((n) => `
    <div class="card"><h4>${n} 根线</h4><ol>${book.wires[n].map((r, i) => `<li>${wireRuleText(r, i === 0)}</li>`).join('')}</ol></div>`).join('');
  const strip = [...STRIP_COLORS, '其他'].map((c) => `<tr><td>${c === '其他' ? '其他颜色' : c + '色'}</td><td>倒计时上<b>任意一位</b>出现 <b class="mono big">${book.strip[c]}</b> 时松开</td></tr>`).join('');
  const simonTable = (parity: number) => `
    <table class="grid"><thead><tr><th>失误次数 ＼ 闪烁</th>${PAD_COLORS.map((c) => `<th>${dot(c)}</th>`).join('')}</tr></thead>
    <tbody>${[0, 1, 2].map((s) => `<tr><th>${s} 次</th>${book.simon[parity][s].map((c) => `<td>${dot(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  $('content').innerHTML = `
  <section>
    <h2>怎么用这本说明书</h2>
    <p>你看不到炸弹，拆弹手看不到这本说明书。让拆弹手描述他看到的东西，你根据规则告诉他怎么做。所有规则都按从上到下的顺序判断：<b>遇到第一条符合的就照做，后面的不用看</b>。</p>
    <p>炸弹上有 5 分钟倒计时。每失误一次，倒计时会走得更快；失误 3 次就会爆炸。</p>
  </section>

  <section>
    <h2>附录 · 炸弹外壳</h2>
    <p>很多规则会问到外壳上的东西，开始前先让拆弹手报一遍：</p>
    <ul>
      <li><b>序列号</b>：白色贴纸上的 6 位字母和数字，最后一位一定是数字。</li>
      <li><b>电池</b>：外壳上的电池节数，可能一节都没有。</li>
      <li><b>指示灯</b>：带三个字母标签的小灯，比如 PWR、NAV。规则只认<b>亮着的</b>灯。</li>
      <li><b>接口</b>：USB、HDMI、网口、音频。</li>
    </ul>
  </section>

  <section>
    <h2>模块一 · 剪线</h2>
    <p>模块上有 3 到 6 根线，<b>从上往下</b>依次是第 1 根、第 2 根……只需要剪对其中一根。先数线的数量，再看对应的规则。</p>
    <div class="cards">${wires}</div>
  </section>

  <section>
    <h2>模块二 · 大按钮</h2>
    <p>一个大圆按钮，有颜色，上面写着字。先决定是"按一下"还是"按住"。</p>
    <ol>${book.button.map((r, i) => `<li>${buttonRuleText(r, i === 0)}</li>`).join('')}</ol>
    <h3>按住时</h3>
    <p>按住按钮后，旁边的灯条会亮起一种颜色。根据灯条颜色，在倒计时显示的数字里<b>任意一位</b>出现下面的数字时松开：</p>
    <table class="list">${strip}</table>
  </section>

  <section>
    <h2>模块三 · 颜色序列</h2>
    <p>四个彩色方块会按顺序闪烁。拆弹手要按下表把<b>每一次闪烁</b>换成另一种颜色，按顺序按出来。每答对一轮，闪烁会多一个，答完所有轮就拆除了。</p>
    <p>注意：要用的表取决于<b>序列号里所有数字加起来</b>是偶数还是奇数；行取决于<b>当前</b>的失误次数，失误后要换行。</p>
    <h3>数字之和是偶数</h3>${simonTable(0)}
    <h3>数字之和是奇数</h3>${simonTable(1)}
  </section>
  <footer>Defuse Duo · 规则文字为原创，玩法致敬 Keep Talking and Nobody Explodes</footer>`;
}

function load(raw: string | null) {
  const c = raw ? decodeCode(raw) : null;
  const code = c ? encodeCode(c) : null;
  render(makeRulebook(c ? c.version : 0), code);
  ($('code') as HTMLInputElement).value = code ? formatCode(code) : '';
  if (raw && !c) $('versionBar').innerHTML = '<span class="err">开局码不对，检查一下有没有输错。</span>';
  return code;
}

$('codeForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const code = load(($('code') as HTMLInputElement).value);
  if (code) history.replaceState(null, '', `?code=${code}`);
});
load(new URLSearchParams(location.search).get('code'));
