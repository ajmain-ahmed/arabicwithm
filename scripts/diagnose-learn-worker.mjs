// Read-only aggregate telemetry. Never print credentials, request headers or bodies.
const token=process.env.CLOUDFLARE_API_TOKEN, account=process.env.CLOUDFLARE_ACCOUNT_ID;
if(!token||!account){console.log('Cloudflare telemetry unavailable: missing existing CI credentials.');process.exit(0)}
async function api(path,body){const r=await fetch('https://api.cloudflare.com/client/v4'+path,{method:body?'POST':'GET',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(20000)});const d=await r.json();if(!r.ok||d.success===false||d.errors?.length){console.log(JSON.stringify({available:false,http:r.status,codes:d.errors?.map(e=>e.code)}));return null}return d}
const settings=await api(`/accounts/${account}/workers/scripts/arabicwithm/settings`);
console.log(JSON.stringify({checkedAt:new Date().toISOString(),hasExplicitCpuLimit:Number.isFinite(settings?.result?.limits?.cpu_ms),limits:settings?.result?.limits,observability:settings?.result?.observability}));
const deploymentResult=await api(`/accounts/${account}/workers/scripts/arabicwithm/deployments`);
const deploymentRows=deploymentResult?.result?.deployments??[];
console.log(JSON.stringify({activeDeployments:deploymentRows.slice(0,1).map(({created_on,versions})=>({created_on,versions}))}));
const deployedAt=deploymentRows.map(d=>Date.parse(d.created_on)).filter(Number.isFinite).sort((a,b)=>b-a)[0];
const start=process.env.LEARN_METRICS_START ?? new Date(Math.max(Date.now()-3600000,deployedAt??0)).toISOString(),end=new Date().toISOString();
const invocationQuery = `query($accountTag:string!,$start:Time!,$end:Time!){viewer{accounts(filter:{accountTag:$accountTag}){workersInvocationsAdaptive(limit:100,filter:{scriptName:"arabicwithm",datetime_geq:$start,datetime_leq:$end}){dimensions{status}quantiles{cpuTimeP50 cpuTimeP99 memoryUsageBytesP50 memoryUsageBytesP99}sum{requests errors subrequests}}}}}`;
const metrics = await api('/graphql', {query: invocationQuery, variables: {accountTag: account, start, end}});
const historicalStart = new Date(Date.now() - 3600000).toISOString();
const historical = await api('/graphql', {query: invocationQuery, variables: {accountTag: account, start: historicalStart, end}});
console.log(JSON.stringify({historicalWindow: {start: historicalStart, end}, historicalWorkerMetrics: historical?.data?.viewer?.accounts?.[0]?.workersInvocationsAdaptive ?? null, note: 'Last-hour Worker-wide samples can include previous deployments. CPU quantiles are microseconds, memory quantiles are bytes.'}));
console.log(JSON.stringify({window:{start,end},workerMetrics:metrics?.data?.viewer?.accounts?.[0]?.workersInvocationsAdaptive??null,note:'Worker-wide sampled aggregates, not Learn-only measurements. CPU units are microseconds. Memory quantiles describe shared isolate usage in bytes.'}));

const telemetry=await api(`/accounts/${account}/workers/observability/telemetry/query`,{queryId:'awm-learn-read-only',dry:true,view:'calculations',timeframe:{from:Date.parse(start),to:Date.parse(end)},ignoreSeries:true,parameters:{filterCombination:'and',filters:[{key:'$workers.scriptName',operation:'eq',type:'string',value:'arabicwithm'},{key:'$metadata.trigger',operation:'includes',type:'string',value:'/learn'}],calculations:[{operator:'count',alias:'invocations'},{key:'$workers.cpuTimeMs',keyType:'number',operator:'p99',alias:'cpuP99Ms'}],groupBys:[{type:'string',value:'$workers.outcome'}],limit:20}});
console.log(JSON.stringify({learnCalculations:telemetry?.result?.calculations?.map(({alias,aggregates})=>({alias,aggregates}))??null,statistics:telemetry?.result?.statistics??null}));

// Separate route families without exposing individual request URLs or sessions.
const accountSettings = await api(`/accounts/${account}/workers/account-settings`);
console.log(JSON.stringify({accountUsageModel: accountSettings?.result?.default_usage_model ?? null}));
const subscriptions = await api(`/accounts/${account}/subscriptions`);
console.log(JSON.stringify({subscriptionProducts: subscriptions?.result?.map(row => ({product: row.rate_plan?.public_name ?? row.rate_plan?.id, state: row.state})) ?? null}));
const resourceStart = new Date(Date.now() - 86400000).toISOString();
for (const routeFamily of ['all', '/books', '/cartoons', '/explore', '/learn', '/profile', '/api/', '/auth/']) {
  const routeTelemetry = await api(`/accounts/${account}/workers/observability/telemetry/query`, {
    queryId: 'awm-resource-route-read-only', dry: true, view: 'calculations',
    timeframe: {from: Date.parse(resourceStart), to: Date.parse(end)}, ignoreSeries: true,
    parameters: {
      filterCombination: 'and',
      filters: [
        {key: '$workers.scriptName', operation: 'eq', type: 'string', value: 'arabicwithm'},
        ...(routeFamily === 'all' ? [] : [{key: '$metadata.trigger', operation: 'includes', type: 'string', value: routeFamily}]),
      ],
      calculations: [{operator: 'count', alias: 'invocations'}, {key: '$workers.cpuTimeMs', keyType: 'number', operator: 'p99', alias: 'cpuP99Ms'}],
      groupBys: [{type: 'string', value: '$workers.outcome'}], limit: 20,
    },
  });
  console.log(JSON.stringify({resourceWindow: {start: resourceStart, end}, routeFamily, calculations: routeTelemetry?.result?.calculations?.map(({alias, aggregates}) => ({alias, aggregates})) ?? null}));
}
