const test=require('node:test');
const assert=require('node:assert/strict');
require('tsx/cjs');
const React=require('react');
global.React=React;
require.extensions['.css']=module=>{module.exports={progress:'progress',stepDot:'stepDot'};};
const {renderToStaticMarkup}=require('react-dom/server');
const {ServiceProgress}=require('../src/features/skilled-services/service-progress.tsx');
test('service progress fills every reached stage and only the connectors before the current stage',()=>{
  for(const [status,done,connected]of [['ACCEPTED',2,1],['EN_ROUTE',3,2],['ARRIVED',4,3],['COMPLETED',5,4]]){
    const service={status,createdAt:'2026-12-19T06:00:00Z',acceptedAt:null,enRouteAt:null,arrivedAt:null,completedAt:null};
    const html=renderToStaticMarkup(React.createElement(ServiceProgress,{service}));
    assert.equal((html.match(/data-done="true"/g)||[]).length,done,status);
    assert.equal((html.match(/data-connected="true"/g)||[]).length,connected,status);
    assert.equal((html.match(/aria-current="step"/g)||[]).length,1,status);
  }
});
