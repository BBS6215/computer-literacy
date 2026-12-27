(() => {
  'use strict';
  const form=document.getElementById('demo-note-form');
  if(form){
    const title=document.getElementById('demo-note-title');
    const body=document.getElementById('demo-note-body');
    const summary=document.getElementById('demo-form-errors');
    const list=document.getElementById('demo-form-error-list');
    const status=document.getElementById('demo-form-status');
    const fields=[
      {input:title,error:document.getElementById('demo-title-error'),help:'demo-title-help',message:'请填写笔记标题。'},
      {input:body,error:document.getElementById('demo-body-error'),help:'demo-body-help',message:'请填写笔记内容。'}
    ];
    function clearErrors(){
      list.replaceChildren();summary.hidden=true;
      fields.forEach(field=>{field.error.hidden=true;field.error.textContent='';field.input.removeAttribute('aria-invalid');field.input.setAttribute('aria-describedby',field.help);});
    }
    form.addEventListener('submit',event=>{
      event.preventDefault();clearErrors();
      const errors=fields.filter(field=>!field.input.value.trim());
      errors.forEach(field=>{
        field.input.setAttribute('aria-invalid','true');
        field.input.setAttribute('aria-describedby',field.help+' '+field.error.id);
        field.error.textContent=field.message;field.error.hidden=false;
        const li=document.createElement('li'),a=document.createElement('a');
        a.href='#'+field.input.id;a.textContent=field.message;li.append(a);list.append(li);
      });
      if(errors.length){
        summary.hidden=false;summary.focus();
        status.textContent='还有 '+errors.length+' 项需要修正；你已输入的文字仍然保留。';
      }else status.textContent='演示提交成功。内容未发送或保存；你可以检查标题与正文仍在页面上。';
    });
    document.getElementById('demo-form-reset').addEventListener('click',()=>{
      form.reset();clearErrors();status.textContent='已重置演示。标题留空，正文恢复为示例文字。';title.focus();
    });
  }
  const start=document.getElementById('demo-request-lost');
  if(start){
    const retry=document.getElementById('demo-request-retry'),next=document.getElementById('demo-request-new');
    const status=document.getElementById('demo-retry-status');
    const operation=document.getElementById('demo-operation'),requestsOutput=document.getElementById('demo-requests'),recordsOutput=document.getElementById('demo-records');
    let requests=0,number=1,records=new Set();
    const id=()=> '记录-'+String(number).padStart(3,'0');
    function request(){
      requests+=1;const fresh=!records.has(id());records.add(id());
      operation.textContent=id();requestsOutput.textContent=String(requests);recordsOutput.textContent=String(records.size);return fresh;
    }
    start.addEventListener('click',()=>{
      request();start.disabled=true;retry.disabled=false;
      status.textContent='服务端已保留 1 条；客户端没有收到答复，结果尚未确认。下一步重试同一业务操作。';
    });
    retry.addEventListener('click',()=>{
      const fresh=request();next.disabled=false;
      status.textContent=fresh?'这是新标识，产生了新记录。':'识别到同一业务操作，返回已有结果；没有新增笔记。真正的新动作需要另一个标识。';
    });
    next.addEventListener('click',()=>{
      number+=1;request();status.textContent='现在模拟另一个新操作 '+id()+'，使用新标识，因此新增一条。这不是之前那次重试。';
    });
    document.getElementById('demo-retry-reset').addEventListener('click',()=>{
      requests=0;number=1;records=new Set();operation.textContent=id();requestsOutput.textContent='0';recordsOutput.textContent='0';
      start.disabled=false;retry.disabled=true;next.disabled=true;
      status.textContent='已重新开始。先模拟一次“对方已处理，但答复丢失”。';
    });
  }
})();
