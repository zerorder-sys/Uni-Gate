import type { Root,RootContent } from 'mdast';
import { visit } from 'unist-util-visit';
import { safeLink,id } from '../../../../shared/schema';
export function nodeText(n:{value?:unknown;children?:unknown}):string {
  return typeof n.value==='string'?n.value:Array.isArray(n.children)?n.children.map(nodeText).join(''):'';
}
export function extensions() {
  return (tree:Root) => {
    let heading=0;
    visit(tree,node=>{
      if(node.type==='heading'){node.data={...node.data,hProperties:{id:`section-${++heading}`}};return;}
      if(node.type!=='containerDirective' && node.type!=='leafDirective')return;
      const type=node.name,attributes=node.attributes??{};
      if(node.type==='containerDirective' && ['note','info','warning','success','details'].includes(type)){
        node.data={hName:type==='details'?'details':'aside',hProperties:{className:['callout',type]}};
        if(type==='details')node.children.unshift({type:'paragraph',data:{hName:'summary'},children:[{type:'text',value:String(attributes.title||'Details').slice(0,180)}]} as RootContent as typeof node.children[number]);
        return;
      }
      if(node.type!=='leafDirective')return;
      const target=nodeText(node).trim().replace(/^media:/,'');
      if(type==='youtube'?!/^[a-zA-Z0-9_-]{11}$/.test(target):type==='linkcard'?!safeLink(target):
        !['pdf','video','audio','file'].includes(type)||(!id.safeParse(target).success && !(type!=='pdf' && safeLink(target))))return;
      node.data={hName:'ug-resource',hProperties:{kind:type,target,label:String(attributes.label||attributes.title||'').slice(0,240)}};
      node.children=[];
    });
    visit(tree,'image',node=>{if(node.title)node.data={...node.data,hProperties:{title:node.title}};});
  };
}
