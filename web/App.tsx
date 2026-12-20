import { Link, NavLink, Route, Routes } from "react-router";
import { FormPage } from "./FormPage.tsx";
import { HistoryPage } from "./HistoryPage.tsx";
import { ReelPage } from "./ReelPage.tsx";
import { ReferencesPage } from "./ReferencesPage.tsx";
import { RulesPage } from "./RulesPage.tsx";

export function App() {
  return (
    <>
      <header className="site-header">
        <Link to="/" className="brand">
          Reel Generator
        </Link>
        <nav>
          <NavLink to="/" end>
            New reel
          </NavLink>
          <NavLink to="/history">History</NavLink>
          <NavLink to="/references">References</NavLink>
          <NavLink to="/rules">Rules</NavLink>
        </nav>
      </header>
      <Routes>
        <Route path="/" element={<FormPage />} />
        <Route path="/reel/:id" element={<ReelPage />} />
        <Route path="/history" element={<HistoryPage />} />
        <Route path="/references" element={<ReferencesPage />} />
        <Route path="/rules" element={<RulesPage />} />
        <Route path="*" element={<FormPage />} />
      </Routes>
    </>
  );
}
