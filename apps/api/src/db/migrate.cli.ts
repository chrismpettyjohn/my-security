import {migrator} from './migrate';

for (const name of await migrator.up()) console.log(`migrated ${name}`);
console.log('Migrations applied');
