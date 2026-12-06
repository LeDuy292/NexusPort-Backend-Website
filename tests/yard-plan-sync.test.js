const {validateGeometry} = require('../database/scripts/sync-current-yard-plan.cjs');
const plan = {areas:[{code:'A04',planning:{bayModules:20,rows:6,tiers:4}}]};
const blocks = [{id:'a04',code:'A04',bay_modules:20,row_count:6,tier_count:4}];
describe('yard drawing version upgrade', () => {
  it('preserves existing slot addresses when the physical geometry is unchanged', () => {
    expect(() => validateGeometry(blocks,[{block_id:'a04',bay:38,row_no:6,tier:4}],plan)).not.toThrow();
  });
  it('refuses to relabel a changed block or truncate an existing slot', () => {
    expect(() => validateGeometry([{...blocks[0],bay_modules:24}],[],plan)).toThrow('relocation plan');
    expect(() => validateGeometry(blocks,[{block_id:'a04',bay:40,row_no:1,tier:1}],plan)).toThrow('outside current geometry');
    expect(() => validateGeometry(blocks,[{block_id:'a04',bay:2,row_no:7,tier:1}],plan)).toThrow('outside current geometry');
  });
});
