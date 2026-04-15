import path from 'node:path';

import { createSingleItemAppServer } from './create-single-item-app-server.js';

const port = Number.parseInt(process.env.PORT ?? '3000', 10);
const dataDirectory = path.resolve(process.cwd(), process.env.APP_DATA_DIR ?? 'data/listings');
const analyzerMode = process.env.APP_LISTING_ANALYZER_MODE ?? 'heuristic';

const server = createSingleItemAppServer({
  dataDirectory,
  analyzerMode,
});

server.listen(port, () => {
  process.stdout.write(
    `Single-item listing app running at http://localhost:${port} using ${analyzerMode} analyzer mode.\n`,
  );
});
