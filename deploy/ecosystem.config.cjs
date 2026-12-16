const path = require('node:path')
const processConfig = (name, script, args) => ({
  name: 'intake-' + name,
  cwd: path.resolve(__dirname, '..', name === 'web' ? 'frontend' : 'backend'),
  script,
  args,
  instances: 1,
  exec_mode: 'fork',
  interpreter: process.execPath,
  autorestart: true,
  exp_backoff_restart_delay: 1000,
  kill_timeout: 15000,
  time: true,
  env: { NODE_ENV: 'production', ...(name === 'web' ? {} : { AWS_PROFILE: 'intake-' + name }) },
})
module.exports = {
  apps: [
    processConfig('web', 'node_modules/next/dist/bin/next', 'start -H 127.0.0.1 -p 3000'),
    ...['api', 'listener', 'worker'].map((name) => processConfig(name, 'dist/server/' + name + '.js')),
  ],
}
