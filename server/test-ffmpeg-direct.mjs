// Test: FFmpeg can consume the DIRECT Videasy HLS playlist if we allow .jpg segments
import { resolveVideasySources, pickBestHls } from './src/services/videasySourceService.js';
import { spawn } from 'node:child_process';

const log = (...args) => console.log('[FFMPEG-DIRECT]', ...args);

try {
  log('Resolving sources for movie 550...');
  const resolved = await resolveVideasySources({ mediaType: 'movie', tmdbId: 550 });
  const best = pickBestHls(resolved.sources);
  if (!best) {
    log('No HLS source found');
    process.exit(1);
  }
  log('Best source:', best.quality, best.url);

  const args = [
    '-hide_banner',
    '-user_agent', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
    '-headers', 'Referer: https://player.videasy.to/\r\n',
    '-allowed_extensions', 'ALL',
    '-http_persistent', '0',
    '-i', best.url,
    '-t', '10',
    '-c', 'copy',
    '-bsf:a', 'aac_adtstoasc',
    '-movflags', 'frag_keyframe+empty_moov+faststart',
    '-f', 'mp4',
    'pipe:1',
  ];

  log('FFmpeg args:', args.join(' '));
  const proc = spawn('ffmpeg', args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  let started = false;
  let bytes = 0;

  const timeout = setTimeout(() => {
    log('TIMEOUT after 30s - killing');
    proc.kill('SIGTERM');
  }, 30_000);

  proc.stdout.on('data', (chunk) => {
    bytes += chunk.length;
    if (!started) {
      started = true;
      log('FFmpeg produced output!');
    }
  });

  let stderr = '';
  proc.stderr.on('data', (c) => {
    stderr += c.toString();
  });

  proc.on('close', (code) => {
    clearTimeout(timeout);
    log('FFmpeg exit code:', code);
    log('Total bytes streamed:', bytes);
    if (code !== 0) {
      // Print last few stderr lines
      const lines = stderr.trim().split('\n');
      log('stderr tail:', lines.slice(-8).join(' | '));
    }
    log('RESULT:', started && bytes > 0 ? 'SUCCESS - direct HLS download works' : 'FAILED');
    process.exit(0);
  });

  proc.on('error', (err) => {
    clearTimeout(timeout);
    log('spawn error:', err.message);
    process.exit(1);
  });
} catch (e) {
  log('FATAL:', e.message);
  process.exit(1);
}

