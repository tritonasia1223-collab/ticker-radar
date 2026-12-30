import {describe,it,expect,vi,afterEach} from 'vitest';
vi.mock('@vercel/blob',async original=>{const actual=await original<typeof import('@vercel/blob')>();return {...actual,head:vi.fn(),del:vi.fn()};});
import {head,del,BlobNotFoundError} from '@vercel/blob';
import {objectExists,deleteObject} from '../server/meetings/media';
afterEach(()=>vi.resetAllMocks());
describe('private object removal verification',()=>{
 it('can repeat deletion after an earlier worker already removed the object',async()=>{vi.mocked(del).mockRejectedValue(new BlobNotFoundError());await expect(deleteObject('meetings/173db865-68eb-4a01-b75f-2fc147a6d169/sample.wav','blob')).resolves.toBeUndefined();});
 it('recognizes the SDK error class even though its name is Error',async()=>{const error=new BlobNotFoundError();expect(error.name).toBe('Error');vi.mocked(head).mockRejectedValue(error);await expect(objectExists('meetings/173db865-68eb-4a01-b75f-2fc147a6d169/sample.wav','blob')).resolves.toBe(false);});
 it('does not turn permission/network failures into successful deletion',async()=>{const error=new Error('permission-or-network-failure');vi.mocked(head).mockRejectedValue(error);await expect(objectExists('meetings/173db865-68eb-4a01-b75f-2fc147a6d169/sample.wav','blob')).rejects.toBe(error);});
});
