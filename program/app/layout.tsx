import type { Metadata } from 'next';
import './globals.css';
import './attendance-register.css';
import './roles.css';
import './crm.css';
import './polish.css';
export const metadata:Metadata={icons:{icon:'/namuna-logo.png',apple:'/namuna-logo.png'},title:'NAMUNA BABY — забота в порядке',description:'Управление частным детским садом: дети, посещаемость, платежи и команда.'};
export const viewport={themeColor:'#131f58'};
export default function RootLayout({children}:{children:React.ReactNode}){return <html lang="ru"><body>{children}</body></html>}
