import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import 'katex/dist/katex.min.css';
import { MarkdownBody,type MarkdownProps } from './Markdown';
export default function MathBody(props:MarkdownProps){return <MarkdownBody {...props} extraRemark={[remarkMath]} extraRehype={[[rehypeKatex,{trust:false,strict:'warn',maxExpand:500,maxSize:20}]]}/>;}
