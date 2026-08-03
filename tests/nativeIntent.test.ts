import {redirectSystemPath} from '../app/+native-intent';

describe('native intent routing',()=>{
  it('routes an expo sharing URL to the quick-save screen',async()=>{await expect(redirectSystemPath({path:'refind://expo-sharing/incoming',initial:true})).resolves.toBe('/handle-share')});
  it('leaves normal deep links unchanged',async()=>{await expect(redirectSystemPath({path:'refind://screenshot/abc',initial:false})).resolves.toBe('refind://screenshot/abc')});
  it('falls back safely for malformed paths',async()=>{await expect(redirectSystemPath({path:'not a url',initial:true})).resolves.toBe('/')});
});
