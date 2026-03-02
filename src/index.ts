#!/usr/bin/env node
import * as http from 'http';

// 🌟 1. ターミナルからの入力（引数）を読み解く関数
function parseArgs() {
  // 最初の2つ（"node"と"ファイル名"）は飛ばして、3つ目以降を取得
  const args = process.argv.slice(2);
  
  let port = 3000; // デフォルトは3000番
  let origin = '';
  let clearCache = false;

  for (let i = 0; i < args.length; i++) {
    const nextArg = args[i + 1];

    if (args[i] === '--port' && nextArg !== undefined) {
      port = parseInt(nextArg, 10);
      i++; // 数字の部分は読み飛ばす
    } else if (args[i] === '--origin' && nextArg !== undefined) {
      origin = nextArg;
      i++; // URLの部分は読み飛ばす
    } else if (args[i] === '--clear-cache' || args[i] === '--rm-cache') {
      clearCache = true;
    }
  }

  // 🌟 2. UX（ユーザー体験）の向上：必須項目がない時は優しく叱る
  if (!origin) {
    console.error('❌ エラー: 転送先のURL(--origin)が指定されていません。');
    console.error('💡 使い方: npx tsx src/index.ts --origin <URL> [--port <ポート番号>] [--rm-cache]');
    process.exit(1); // プログラムを安全に終了させる
  }

  return { port, origin, clearCache };
}

// 🌟 3. 関数を実行して、ユーザーの指示を受け取る！
const options = parseArgs();

const ORIGIN_URL = options.origin;
const PORT = options.port;

// キャッシュの準備
interface CacheEntry {
  statusCode: number;
  headers: http.IncomingHttpHeaders;
  body: Buffer;
}
const cache = new Map<string, CacheEntry>();

// 🌟 4. キャッシュクリアの指示があった場合の処理
if (options.clearCache) {
  cache.clear();
  console.log('🧹 キャッシュを初期化(--rm-cache)しました。');
}

// ここから下は、前回と同じプロキシサーバーの処理です
const server = http.createServer((clientReq, clientRes) => {
  console.log(`\n[リクエスト受信] ${clientReq.method} ${clientReq.url}`);
  const cacheKey = clientReq.url || '/';

  // キャッシュHITの確認
  if (clientReq.method === 'GET' && cache.has(cacheKey)) {
    console.log(`⚡️ [キャッシュ HIT!] メモ帳から即座に返します: ${cacheKey}`);
    const cachedData = cache.get(cacheKey)!;

    const responseHeader = { ...cachedData.headers, 'X-Cache': 'HIT'};
    clientRes.writeHead(cachedData.statusCode, responseHeader);
    clientRes.end(cachedData.body);
    return;
  }

  console.log(`🐌 [キャッシュ MISS] Originサーバへ取りに行きます: ${cacheKey}`);

  const proxyHeaders = { ...clientReq.headers };
  proxyHeaders['host'] = new URL(ORIGIN_URL).host;

  const proxyReq = http.request(
    ORIGIN_URL + clientReq.url,
    { method: clientReq.method, headers: proxyHeaders },
    (originRes) => {
      const chunks: Buffer[] = [];

      originRes.on('data', (chunk) => {
        chunks.push(chunk);
        clientRes.write(chunk);
      });

      originRes.on('end', () => {
        clientRes.end();
        if (clientReq.method === 'GET' && originRes.statusCode === 200) {
          const fullBody = Buffer.concat(chunks);
          cache.set(cacheKey, {
            statusCode: originRes.statusCode,
            headers: originRes.headers,
            body: fullBody,
          });
          console.log(`💾 [キャッシュ 保存] メモ帳に記録しました: ${cacheKey}`);
        }
      });
    }
  );

  proxyReq.on('error', (err) => {
    console.error('[エラー発生]', err.message);
    if (!clientRes.headersSent) {
      clientRes.writeHead(502);
      clientRes.end('502 Bad Gateway');
    }
  });

  clientReq.pipe(proxyReq);
});

server.listen(PORT, () => {
  console.log(`\n🚀 キャッシュプロキシが起動しました: http://localhost:${PORT}`);
  console.log(`👉 転送先(Origin): ${ORIGIN_URL}`);
});