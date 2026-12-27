import type {ReactNode} from 'react';
import {useWorkspace} from '../business';
export function ModuleAccess({module,children}:{module:string;children:ReactNode}){const {canModule,loading}=useWorkspace(true);return loading?<p role="status">Loading access…</p>:canModule(module)?<>{children}</>:<p role="alert">You do not have permission to view this module.</p>;}
