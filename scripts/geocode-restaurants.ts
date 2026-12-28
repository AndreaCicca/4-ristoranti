import { runGeocodingPipeline, type GeocodeOptions } from './geocoding/engine.ts';

function parseArgs(argv: string[]): GeocodeOptions {
  const options: GeocodeOptions = {};
  for (const arg of argv) {
    if (arg === '--only-winners') options.onlyWinners = true;
    else if (arg === '--retry-missing') options.retryMissing = true;
    else if (arg === '--force') options.force = true;
    else if (arg === '--deep') options.deep = true;
    else if (arg === '--report') options.reportOnly = true;
    else if (arg.startsWith('--season=')) {
      const val = Number(arg.slice('--season='.length));
      if (Number.isFinite(val)) options.season = val;
    } else if (arg.startsWith('--limit=')) {
      const val = Number(arg.slice('--limit='.length));
      if (Number.isFinite(val) && val > 0) options.limit = val;
    } else if (arg.startsWith('--concurrency=')) {
      const val = Number(arg.slice('--concurrency='.length));
      if (Number.isFinite(val) && val > 0) options.concurrency = val;
    }
  }
  return options;
}

runGeocodingPipeline(parseArgs(process.argv.slice(2))).catch((err) => {
  console.error('Errore fatale nel geocoding:', err);
  process.exit(1);
});
