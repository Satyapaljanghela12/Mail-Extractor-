const path = require('node:path')
const cwd = path.resolve(__dirname, '..')
const processConfig = (name, script, args) => ({
  name: 'intake-' + name,
  cwd,
  script,
  args,
  instances: 1,
  exec_mode: 'fork',
  interpreter: process.execPath,
  autorestart: true,
  exp_backoff_restart_delay: 1000,
  kill_timeout: 15000,
  time: true,
  env: { NODE_ENV: 'production', AWS_PROFILE: 'intake-' + name },
})
module.exports = {
  apps: [
    processConfig('web', 'node_modules/next/dist/bin/next', 'start -H 127.0.0.1 -p 3000'),
    ...['api', 'listener', 'worker'].map((name) =>
      processConfig(name, 'node_modules/tsx/dist/cli.mjs', 'server/' + name + '.ts'),
    ),
  ],
}
