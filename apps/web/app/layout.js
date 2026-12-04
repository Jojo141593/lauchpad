import "./globals.css";
import { Chrome } from "../components/Chrome";

export const metadata = {
  title: "Lauchpad",
  description: "Devnet and BSC testnet memecoin launchpad",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>
        <Chrome>{children}</Chrome>
      </body>
    </html>
  );
}
