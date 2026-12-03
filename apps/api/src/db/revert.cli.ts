import {migrator} from './migrate';

const name = await migrator.revertLast();
console.log(name ? `reverted ${name}` : 'nothing to revert');
