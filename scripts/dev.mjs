import concurrently from 'concurrently'
concurrently(['npm:api', 'npm:worker', 'npm:listener', 'npm:web'], {
  killOthersOn: ['failure', 'success'],
}).result.catch(() => {
  process.exitCode = 1
})
