import { useQueryClient } from "@tanstack/react-query";
import { Component, useState, type ReactNode } from "react";

import { ConnectScreen } from "./components/connect/ConnectScreen";
import { Workspace } from "./components/layout/Workspace";
import { RolePicker } from "./components/role/RolePicker";
import { Button } from "./components/ui/Button";
import { useGraph } from "./store/graph";
import { useSession } from "./store/session";

/** connect → role (first visit only) → workspace */
export default function App() {
  const connection = useSession((s) => s.connection);
  const role = useSession((s) => s.role);
  const setConnection = useSession((s) => s.setConnection);
  const [picking, setPicking] = useState(false);
  const [entered, setEntered] = useState(false); // the "Connected" summary stays until Continue
  const qc = useQueryClient();

  if (!connection || !entered)
    return <ConnectScreen onDone={() => { setEntered(true); setPicking(role === null); }} />;
  if (picking || role === null) return <RolePicker onDone={() => setPicking(false)} />;
  return (
    <ErrorBoundary>
      <Workspace onSwitchDb={() => {
        useGraph.getState().reset();
        qc.clear();
        setConnection(null);
        setEntered(false);
      }} />
    </ErrorBoundary>
  );
}

class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="ll-backdrop flex h-full items-center justify-center">
        <div className="ll-panel max-w-md p-6 text-center">
          <p className="text-lg font-bold">Something went wrong on this screen</p>
          <p className="mt-1 text-muted">Your data is safe. Reloading usually fixes it.</p>
          <Button tone="primary" className="mt-4" onClick={() => location.reload()}>Reload</Button>
        </div>
      </div>
    );
  }
}
