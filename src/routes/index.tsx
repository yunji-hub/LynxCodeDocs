import { useLanguage } from '@/local/i18n';
import { createHashRouter, RouterProvider, Navigate, type RouteObject } from 'react-router-dom';
import Layout from '@/layout';
import routes from './routes/base';
const router = createHashRouter([{path:'/', element:<Layout />, children:[{index:true,element:<Navigate to="/document" replace />},...(routes as RouteObject[])]}, {path:'*',element:<Navigate to="/document" replace />}]);
export default function Router(){
    useLanguage(); return <RouterProvider router={router}/>; }
