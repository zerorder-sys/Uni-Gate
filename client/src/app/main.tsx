import { Component,lazy,Suspense,type ErrorInfo,type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter,RouterProvider,Navigate } from 'react-router-dom';
import { QueryClientProvider } from '@tanstack/react-query';
import { queries } from '../services/api';
import { SiteProvider } from './Site';
import Portal,{Login} from '../pages/public/Portal';
import '../styles/app.css';
const Viewer=lazy(()=>import('../pages/public/Viewer')),Admin=lazy(()=>import('../pages/admin/Admin'));
class Boundary extends Component<{children:ReactNode},{crashed:boolean}> {
  state={crashed:false};
  static getDerivedStateFromError(){return {crashed:true};}
  componentDidCatch(_error:Error,_info:ErrorInfo){/* Do not send private editor or reader state to external telemetry. */}
  render(){return this.state.crashed?<div className="center-screen"><h1>Unable to display this view</h1><p>Reload the gateway to reconnect.</p><a className="btn" href="/">Return to portal</a></div>:this.props.children;}
}
const router=createBrowserRouter([{path:'/',element:<Portal/>},{path:'/entry',element:<Login/>},{path:'/view',element:<Viewer/>},{path:'/admin/*',element:<Admin/>},{path:'*',element:<Navigate to="/" replace/>}]);
createRoot(document.getElementById('root')!).render(<Boundary><QueryClientProvider client={queries}><SiteProvider><Suspense fallback={<div className="skeleton" aria-label="Opening workspace"/>}><RouterProvider router={router}/></Suspense></SiteProvider></QueryClientProvider></Boundary>);
