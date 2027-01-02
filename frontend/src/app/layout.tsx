import type { Metadata } from "next";
import "./globals.css";
import { AuthProvider } from "@/context/AuthContext";
import LiveEvents from "@/components/LiveEvents";

export const metadata: Metadata = {
  title:"Intellinote",
  description : "AI-powered collaborative learning workspace",
}

export default function RootLayout ({children}:{children : React.ReactNode}){
  return(
    <html lang="en">
      <body>
        <AuthProvider>{children}<LiveEvents /></AuthProvider>
      </body>
    </html>
  );
}