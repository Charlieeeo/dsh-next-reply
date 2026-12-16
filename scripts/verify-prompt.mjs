// 自查：解出会话日志里注入的提示词原文，确认插件加载的是哪一版
//
// 用法：node scripts/verify-prompt.mjs [会话目录或日志文件路径]
//   路径形如  ~/.dsh/sessions/<工作区>/session-<id>/session.v4.jsonl.zstd
//   不传参数则自动取 ~/.dsh/sessions 下最近修改的那个
//
// 为什么要看日志而不是看文件：提示词是插件模块加载时一次性固化的常量。
// 你改了插件源码或装了新版本，运行中的宿主仍按旧文本注入，旧会话也继续
// 用旧文案。唯一可靠的证据是会话日志里 system/message 的原文。
//
// 只认 system 消息：助手和工具消息里也会出现这段文字——那是有人在讨论或
// 引用它，不是宿主注入的。第一版脚本没做这个过滤，把讨论里引用的旧文案
// 当成了注入证据，误报成 V2。

import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { zstdDecompressSync } from 'node:zlib';

const MAGIC = Buffer.from([0x28, 0xb5, 0x2f, 0xfd]);

function findLog(arg) {
  if (arg) {
    const p = join(arg, 'session.v4.jsonl.zstd');
    if (existsSync(p)) return p;
    if (existsSync(arg)) return arg;
    console.error(`找不到会话日志：${arg}`);
    console.error('用法：node scripts/verify-prompt.mjs [会话目录或日志文件路径]');
    console.error('路径应形如  ~/.dsh/sessions/<工作区>/session-<id>/session.v4.jsonl.zstd');
    process.exit(1);
  }
  const root = join(homedir(), '.dsh', 'sessions');
  const files = [];
  for (const ws of readdirSync(root)) {
    const dir = join(root, ws);
    let sessions = [];
    try { sessions = readdirSync(dir); } catch { continue; }
    for (const s of sessions) {
      const p = join(dir, s, 'session.v4.jsonl.zstd');
      if (existsSync(p)) files.push(p);
    }
  }
  if (!files.length) throw new Error('~/.dsh/sessions 下没有会话日志');
  files.sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs);
  return files[0];
}

// 日志是多个 zstd 帧首尾相接的，单帧解压只拿到第一段
function frames(path) {
  const data = readFileSync(path);
  const out = [];
  let start = -1;
  for (let i = 0; i <= data.length - 4; i++) {
    if (data.readUInt32LE(i) === MAGIC.readUInt32LE(0)) {
      if (start >= 0) out.push(data.subarray(start, i));
      start = i;
    }
  }
  if (start >= 0) out.push(data.subarray(start));
  return out.map((buf) => {
    try { return zstdDecompressSync(buf).toString('utf8'); }
    catch { return ''; }
  }).join('\n');
}

function detect(text) {
  if (!text.includes('每轮结尾的下一步选项')) return null;
  if (text.includes('长度不是约束') && text.includes('对象：改哪个文件')) {
    if (text.includes('第 4 条') && text.includes('丢弃')) {
      return { ver: 'V4', desc: '无字数范围 + 三要素 + 明确只显示前 3 条（0.10.0 起）' };
    }
    return { ver: 'V3', desc: '无字数范围 + 要求对象/条件/下一步（0.9.0–0.9.1）' };
  }
  if (/20[–-]80/.test(text)) {
    return { ver: 'V2', desc: '每项 20–80 个汉字（0.9.0 开发中，未正式发布）' };
  }
  if (/8[–-]40/.test(text)) {
    return { ver: 'V1', desc: '每项 8–40 个汉字（0.8.0 及更早）' };
  }
  return { ver: '?', desc: '含下一步选项段，但文案不匹配任何已知版本' };
}

const path = findLog(process.argv[2]);
const text = frames(path);
const hits = [];
for (const line of text.split('\n')) {
  if (!line.includes('每轮结尾的下一步选项')) continue;
  try {
    const ev = JSON.parse(line);
    // 只认 system 消息。助手和工具消息里也会出现这段文字——
    // 那是有人在讨论或引用它，不是宿主注入的，不能当证据。
    if (ev?.type !== 'system/message') continue;
    const msg = ev?.data?.message;
    if (!msg || msg.role !== 'system') continue;
    const body = (msg.content || [])
      .filter((b) => b && typeof b.text === 'string')
      .map((b) => b.text)
      .join('\n');
    const v = detect(body);
    if (v) hits.push({ time: ev.time, ver: v.ver, desc: v.desc });
  } catch { /* 不是完整 JSON 行，跳过 */ }
}

console.log(`日志：${path}`);
if (!hits.length) {
  console.log('没找到注入的「下一步选项」提示词。');
  console.log('可能是这个会话没开插件，或插件没装/没加载——先看设置页插件列表。');
  process.exit(0);
}
// 宿主会在每一步重发同一段系统提示，这里按时间排序取最后一次
hits.sort((a, b) => a.time - b.time);
const last = hits[hits.length - 1];
console.log(`共 ${hits.length} 处 system 注入，最后一处在 ${new Date(last.time).toLocaleString()}：`);
console.log(`  版本 ${last.ver} — ${last.desc}`);
console.log('');
console.log('版本对照：');
console.log('  V4 = 无字数范围 + 三要素 + 明确只显示前 3 条（0.10.0 起）');
console.log('  V3 = 无字数范围，要求对象/条件/下一步（0.9.0–0.9.1）');
console.log('  V2 = 每项 20–80 个汉字（0.9.0 开发中，未正式发布）');
console.log('  V1 = 每项 8–40 个汉字（0.8.0 及更早）');
console.log('');
console.log(last.ver === 'V4'
  ? '→ 已是 0.10.0 的新文案。若界面上的建议仍像旧版，那是模型还没按新要求写，'
  : '→ 不是最新文案。改插件源码后必须重启 DSH 并新建会话，旧会话不会变。');
if (last.ver !== 'V4') {
  console.log('   步骤：①关掉 DSH ②重装/更新插件 ③重启 DSH ④新建会话再跑一次本脚本。');
}
