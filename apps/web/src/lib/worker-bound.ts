export const resolveWorkerBound = (
  parallelism: number,
  requestedWorkers: number,
): number => {
  const cpuBound = Math.max(1, Math.floor(parallelism / 2));

  return Number.isInteger(requestedWorkers) && requestedWorkers > 0
    ? Math.min(requestedWorkers, cpuBound)
    : cpuBound;
};
