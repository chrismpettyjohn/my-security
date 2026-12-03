import {migrator} from './migrate';

const name = process.argv.slice(2).join(' ').trim();
if (!name) {
  console.error('usage: bun run db:create <name>');
  process.exit(1);
}
console.log(`created ${migrator.create(name)}`);
