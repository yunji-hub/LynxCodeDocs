import { rememberModelLabels } from '@/local/modelDisplay';
import Select from './BoundedModelSelect';
import { useEffect, useState } from 'react';
import { Modal, Input, Button, Tooltip, App } from 'antd';
import { Gear, GearSix, Globe, MoonStars, Sun, Sparkle, Robot, Key, ArrowSquareOut, Check, X, Link } from '@phosphor-icons/react';
import { PROVIDER_LIST, CUSTOM_URL_PROVIDERS, readSettings, readProvider, selectProvider, saveProvider, getProviderModels } from '@/local/model';
import type { ModelInfo } from '@/local/modelCatalog';
import { setColorMode, useColorMode } from '@/local/appearance';
import { language, setLanguage, t, useLanguage } from '@/local/i18n';
import './settings.less';
export default function Settings(){
 useLanguage();
 const [open,setOpen]=useState(false);
 const [provider,setProvider]=useState(()=>readSettings().provider);
 const [model,setModel]=useState(()=>readProvider(provider).model);
 const [apiKey,setApiKey]=useState(()=>readProvider(provider).apiKey);
 const [baseUrl,setBaseUrl]=useState(()=>readProvider(provider).baseUrl);
 const [models,setModels]=useState<ModelInfo[]>([]);
 const [loading,setLoading]=useState(false);
 const [revision,setRevision]=useState(0);
 const mode=useColorMode();const {message}=App.useApp();
 const current=PROVIDER_LIST.find(p=>p.name===provider)!;
 useEffect(()=>{if(!open)return;let active=true;setLoading(true);setModels(PROVIDER_LIST.flatMap(p=>p.staticModels));const configured=readSettings().providers;Promise.all(PROVIDER_LIST.map(p=>configured[p.name]?.apiKey?.trim()||CUSTOM_URL_PROVIDERS.includes(p.name)&&configured[p.name]?.baseUrl?getProviderModels(p.name):Promise.resolve(p.staticModels))).then(lists=>{if(active)setModels(lists.flat())}).finally(()=>{if(active)setLoading(false)});return()=>{active=false};},[open,revision]);
 const changeProvider=(name:string)=>{selectProvider(name);const saved=readProvider(name);setProvider(name);setModel(saved.model);setApiKey(saved.apiKey);setBaseUrl(saved.baseUrl);};
 const changeModel=(value:string)=>{setModel(value);saveProvider(provider,{model:value.trim()});};
 const saveKey=()=>{saveProvider(provider,{apiKey:apiKey.trim()});setApiKey(apiKey.trim());setRevision(v=>v+1);message.success(t('API Key 已保存'));};
 const saveBaseUrl=()=>{try{const url=new URL(baseUrl);if(!['http:','https:'].includes(url.protocol))throw new Error();saveProvider(provider,{baseUrl:baseUrl.trim().replace(/\/+$/,'')});setRevision(v=>v+1);}catch{message.error(t('请输入有效的接口地址'));}};
 const changeBaseUrl=(value:string)=>{setBaseUrl(value);saveProvider(provider,{baseUrl:value.trim().replace(/\/+$/,'')});setRevision(v=>v+1);};
 const openSettings=()=>{const name=readSettings().provider;const config=readProvider(name);setProvider(name);setModel(config.model);setApiKey(config.apiKey);setBaseUrl(config.baseUrl);setRevision(v=>v+1);setOpen(true);};
 useEffect(()=>{window.addEventListener('genrev-open-settings',openSettings);return()=>window.removeEventListener('genrev-open-settings',openSettings);},[]);
 const options=models.filter(m=>m.provider===provider).map(m=>({value:m.name,label:m.label||m.name}));if(!options.some(m=>m.value===model))options.unshift({value:model,label:model||t('暂无可用模型')});
 useEffect(()=>{if(!open)return;rememberModelLabels([{provider,name:model,label:models.find(m=>m.provider===provider&&m.name===model)?.label||model}]);},[open,models,provider,model]);
 return <><Tooltip title={t('系统设置')}><button className="settings-trigger" aria-label={t('系统设置')} onClick={openSettings}><Gear size={21} weight="regular"/></button></Tooltip>
 <Modal open={open} onCancel={()=>setOpen(false)} footer={null} width={680} centered className="system-settings-modal" closeIcon={<X size={20}/>} title={<div className="settings-heading"><span className="settings-heading-icon"><GearSix size={23}/></span><div><h2>{t('系统设置')}</h2><p>{t('配置模型服务商、语言与外观')}</p></div></div>}>
 <div className="settings-tabs"><span><Sparkle size={17}/>{t('模型服务商')}</span></div>
 <div className="settings-panel">
 <section className="model-settings-section"><div className="settings-section-label"><Robot size={17}/>{t('当前模型')}</div>
 <div className="settings-field-grid"><Select aria-label={t('模型服务商')} value={provider} options={[...PROVIDER_LIST].sort((a,b)=>a.name.localeCompare(b.name,'en',{sensitivity:'base'})).map(p=>({value:p.name,label:p.name}))} onChange={changeProvider}/><Select aria-label={t('模型名称')} showSearch optionFilterProp="label" value={model} options={options} onChange={changeModel} loading={loading}/></div>
 <label className="settings-field-label" htmlFor="custom-model-id">{t('自定义模型 ID')}</label><Input id="custom-model-id" value={model} onChange={e=>changeModel(e.target.value)} placeholder={t('输入模型 ID，例如 deepseek-chat')}/>
 <Button type="link" className="settings-refresh" loading={loading} onClick={()=>setRevision(v=>v+1)}>{t(loading?'正在加载模型列表...':'刷新模型列表')}</Button>
 <p className="settings-catalog-hint">{t('保存 API Key 后自动获取厂商模型；失败时显示默认列表，也可手动输入模型 ID。')}</p>
 </section>
 <section className="model-settings-section"><label className="settings-section-label" htmlFor="provider-api-key"><Key size={17}/>{provider} API Key</label><div className="settings-key-row"><Input.Password id="provider-api-key" value={apiKey} onChange={e=>setApiKey(e.target.value)} placeholder={t('输入 API Key')} autoComplete="off"/><Button type="primary" icon={<Check size={16}/>} onClick={saveKey}>{t('保存')}</Button></div>
 {current.getApiKeyLink&&<a href={current.getApiKeyLink} target="_blank" rel="noreferrer" className="settings-key-link"><ArrowSquareOut size={14}/>{'labelForGetApiKey' in current?current.labelForGetApiKey:t('获取 API Key')}</a>}
 </section>
 {CUSTOM_URL_PROVIDERS.includes(provider)&&<section className="model-settings-section"><label className="settings-section-label" htmlFor="provider-base-url"><Link size={17}/>{t('接口地址')}</label><Input id="provider-base-url" value={baseUrl} onChange={e=>changeBaseUrl(e.target.value)} onPressEnter={saveBaseUrl} placeholder="https://api.example.com/v1"/></section>}
 {['Kimi','Qwen'].includes(provider)&&<details key={provider} className="settings-advanced model-settings-section"><summary>{t('高级设置')}</summary><p className="settings-catalog-hint">{t('默认使用官方接口地址，仅在使用其他地区或专属接口时修改。')}</p><label className="settings-section-label" htmlFor="provider-base-url"><Link size={17}/>{t('接口地址')}</label><Input id="provider-base-url" value={baseUrl} onChange={e=>changeBaseUrl(e.target.value)} onPressEnter={saveBaseUrl} placeholder="https://api.example.com/v1"/></details>}
 </div>
 <div className="settings-footer"><span>{t('界面偏好')}</span><div className="settings-quick-controls"><Tooltip title={t('切换语言')}><button aria-label={t('切换语言')} onClick={()=>setLanguage(language()==='zh'?'en':'zh')}><Globe size={18}/><span>{language()==='zh'?'ZH':'EN'}</span></button></Tooltip><span className="settings-control-divider"/><Tooltip title={mode==='dark'?t('切换浅色模式'):t('切换深色模式')}><button aria-label={mode==='dark'?t('切换浅色模式'):t('切换深色模式')} aria-pressed={mode==='dark'} onClick={()=>setColorMode(mode==='dark'?'light':'dark')}>{mode==='dark'?<Sun size={21}/>:<MoonStars size={21}/>}</button></Tooltip></div></div>
 </Modal></>;
}
