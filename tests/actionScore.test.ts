import {actionReason} from '@/utils/actionScore'; import {fixtures} from './fixtures';
test('explicit Needs Action items receive a clear reason',()=>expect(actionReason(fixtures.find(x=>x.status==='needs-action')!).reasons).toContain('Marked as Needs Action'));
test('archived items do not appear in Needs Action',()=>{
  const item=fixtures.find(x=>x.status==='inbox')!;
  expect(actionReason({...item,status:'archived'}).score).toBe(0);
});
