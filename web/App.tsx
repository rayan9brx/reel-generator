import { Route, Routes } from "react-router";
import { FormPage } from "./FormPage.tsx";
import { ReelPage } from "./ReelPage.tsx";

export function App() {
  return (
    <Routes>
      <Route path="/" element={<FormPage />} />
      <Route path="/reel/:id" element={<ReelPage />} />
      <Route path="*" element={<FormPage />} />
    </Routes>
  );
}
