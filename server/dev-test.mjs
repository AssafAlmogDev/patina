// Development server with a throwaway home, so testing never touches real projects.
import path from 'node:path';
import { startServer } from './index.mjs';
const home = path.resolve('.dev-home'); const { port } = await startServer({ port: 4872, home }); console.log(`Test server on ${port}, data in ${home}`);
