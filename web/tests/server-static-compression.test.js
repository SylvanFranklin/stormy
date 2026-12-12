import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, writeFile, rm } from 'node:fs/promises';
import { withServer } from './helpers/server.js';
import { request } from 'node:http';
import { brotliCompressSync, gzipSync, brotliDecompressSync, gunzipSync } from 'node:zlib';

test('static compressed assets negotiate encoding, cache validators, and HEAD correctly', async () => {
  const dist=new URL('../dist/assets/',import.meta.url), name=`compression-test-${process.pid}.js`;
  await mkdir(dist,{recursive:true});
  const path=new URL(name,dist), source=Buffer.from('const game = "Stormy Seas";'.repeat(50));
  await Promise.all([writeFile(path,source),writeFile(new URL(name+'.br',dist),brotliCompressSync(source)),writeFile(new URL(name+'.gz',dist),gzipSync(source))]);
  const fetchAsset=(port,headers={},method='GET')=>new Promise((resolve,reject)=>{const req=request({hostname:'127.0.0.1',port,path:'/assets/'+name,headers,method},res=>{const chunks=[];res.on('data',chunk=>chunks.push(chunk));res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,body:Buffer.concat(chunks)}));});req.on('error',reject);req.end();});
  try { await withServer({},async({port})=>{
    const br=await fetchAsset(port,{'accept-encoding':'gzip, br'});
    assert.equal(br.headers['content-encoding'],'br'); assert.equal(br.headers.vary,'Accept-Encoding'); assert.match(br.headers['content-type'],/^text\/javascript/); assert.deepEqual(brotliDecompressSync(br.body),source);
    const gz=await fetchAsset(port,{'accept-encoding':'br;q=0, gzip'}); assert.equal(gz.headers['content-encoding'],'gzip'); assert.deepEqual(gunzipSync(gz.body),source);
    const plain=await fetchAsset(port); assert.equal(plain.headers['content-encoding'],undefined); assert.deepEqual(plain.body,source); assert.notEqual(plain.headers.etag,br.headers.etag);
    const cached=await fetchAsset(port,{'accept-encoding':'br','if-none-match':br.headers.etag}); assert.equal(cached.status,304); assert.equal(cached.headers.vary,'Accept-Encoding');
    const head=await fetchAsset(port,{'accept-encoding':'br'},'HEAD'); assert.equal(head.headers['content-encoding'],'br'); assert.equal(head.body.length,0);
  }); } finally {await Promise.all(['','.br','.gz'].map(ext=>rm(new URL(name+ext,dist),{force:true})));}
});
