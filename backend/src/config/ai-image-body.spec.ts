import { Body, CanActivate, Controller, ExecutionContext, Injectable, Post, UnauthorizedException, UseGuards } from '@nestjs/common';
import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import type { AddressInfo } from 'node:net';
import { MetricsService } from '../metrics/metrics.service';
import { setupHttp } from './setup-http';

const imageRoutes=['v1/ai/agent/chat','v1/ai/agent/chat/stream','v1/ai/chat','v1/ai/chat/stream','v1/ai/responses',
  'v1/ai-gateway/agent/chat','v1/ai-gateway/agent/chat/stream','v1/ai-gateway/chat','v1/ai-gateway/chat/stream','v1/ai-gateway/responses'];
@Injectable()
class ImageSessionGuard implements CanActivate {
  canActivate(context: ExecutionContext) {
    if(context.switchToHttp().getRequest().headers.authorization!=='Bearer image-fixture')throw new UnauthorizedException();
    return true;
  }
}
@Controller()
@UseGuards(ImageSessionGuard)
class ImageLimitFixture {
  @Post([...imageRoutes,'v1/ai/embeddings','v1/ordinary'])
  accept(@Body() value: Record<string,unknown>) { return {bytes:JSON.stringify(value).length}; }
}
describe('Bounded inline image HTTP routes',()=>{
  let app:INestApplication,base:string;
  beforeAll(async()=>{
    const module=await Test.createTestingModule({controllers:[ImageLimitFixture],providers:[ImageSessionGuard,
      {provide:ConfigService,useValue:new ConfigService({app:{nodeEnv:'test',corsOrigin:'https://fixture.test'},
        logging:{level:'error',httpSampleRate:0},storage:{provider:'disabled'},video:{cloudEnabled:false}})},
      {provide:MetricsService,useValue:{active:{inc:jest.fn(),dec:jest.fn()},record:jest.fn()}},
    ]}).compile();
    app=module.createNestApplication({logger:false});setupHttp(app);await app.listen(0,'127.0.0.1');
    base=`http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}/api/`;
  });
  afterAll(async()=>{await app.close();});
  const request=(route:string,size:number,authenticated=true)=>fetch(base+route,{method:'POST',headers:{'Content-Type':'application/json',
    ...(authenticated?{Authorization:'Bearer image-fixture'}:{})},body:JSON.stringify({data:'x'.repeat(size)})});
  it('accepts bounded images above the ordinary text limit on each supported alias',async()=>{
    for(const route of imageRoutes){const response=await request(route,180000);expect(response.status).toBe(201);
      expect(response.headers.get('cache-control')).toBe('private, no-store');expect((await response.json()).bytes).toBeGreaterThan(180000);}
  });
  it('still authenticates after image parsing',async()=>{
    const response=await request(imageRoutes[0],180000,false);expect(response.status).toBe(401);await response.arrayBuffer();
  });
  it('rejects overflow and retains the ordinary small parser on unrelated/embedding routes',async()=>{
    for(const [route,size] of [[imageRoutes[0],1600000],['v1/ordinary',180000],['v1/ai/embeddings',180000]] as const){
      const response=await request(route,size);expect(response.status).toBe(413);expect(await response.text()).not.toContain('x'.repeat(100));}
    const response=await request('v1/ordinary',100);expect(response.status).toBe(201);await response.arrayBuffer();
  });
});
