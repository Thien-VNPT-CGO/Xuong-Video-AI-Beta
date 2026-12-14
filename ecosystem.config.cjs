const path = require('node:path');

/**
 * PM2 ecosystem cho Mr. Thiên - Xưởng Video AI (production).
 * Chạy: pm2 start ecosystem.config.cjs
 */
module.exports = {
  apps: [
    {
      name: 'mrthien-xuong-video-ai',
      cwd: path.join(__dirname, 'server'),
      script: 'dist/index.js',
      node_args: '--env-file=.env.production',
      interpreter: 'node',
      exec_mode: 'fork',
      instances: 1,
      autorestart: true,
      max_restarts: 30,
      restart_delay: 3000,
      max_memory_restart: '1G',
      out_file: path.join(__dirname, 'logs', 'server.out.log'),
      error_file: path.join(__dirname, 'logs', 'server.err.log'),
      merge_logs: true,
      time: true,
      env: {
        NODE_ENV: 'production'
      }
    }
  ]
};
