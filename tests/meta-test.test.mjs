import test from 'node:test'
import assert from 'node:assert/strict'
import app from '../src/meta-test.js'
import base from '../src/worker.js'
test('Diagnóstico da CAPI isolado do checkout e restrito ao administrador',async t=>{
 assert.equal(typeof app.scheduled,typeof base.scheduled)
 const origin='https://admin.victordotrafego.com.br'
 const call=(code,auth='Bearer fake')=>app.fetch(new Request(origin+'/api/meta-test',{method:'POST',headers:{origin,authorization:auth,'X-Meta-Test':code}}),{META_CAPI_TOKEN:'test-secret'})
 let count=0
 t.mock.method(globalThis,'fetch',(url,o)=>{
 if(url.includes('admin_users'))return Response.json(o.headers.Authorization==='Bearer fake'?[{}]:[])
 count++
 assert.equal(o.redirect,'manual')
 assert.equal(o.headers.Authorization,'Bearer test-secret')
 const b=JSON.parse(o.body)
 assert.equal(b.test_event_code,'TEST70987')
 assert.equal(b.data[0].event_name,'VictorAdminTest')
 assert.deepEqual(Object.keys(b.data[0].user_data),['external_id'])
 return Response.json({events_received:count===1?1:0})
 })
 assert.equal((await call('TEST70987','Bearer visitor')).status,403)
 assert.equal((await call('abc')).status,400)
 assert.equal(count,0)
 assert.equal((await call('TEST70987')).status,200)
 assert.equal((await call('TEST70987')).status,502)
})
