// Split hosting: Vercel owns the dashboard. Keep the staging stack unchanged.
const { apps } = require('./ecosystem.config.cjs')
module.exports = {
  apps: apps.filter((app) => app.name !== 'intake-web'),
}
