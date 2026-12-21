import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Route, Switch } from "wouter";
import ErrorBoundary from "./components/ErrorBoundary";
import { ThemeProvider } from "./contexts/ThemeContext";
import NewsSite from "./pages/NewsSite";
import NotFound from "./pages/NotFound";

function Router() {
  return <Switch>
    <Route path="/" component={NewsSite}/>
    <Route path="/news/:section" component={NewsSite}/>
    <Route path="/news/:section/:subcategory" component={NewsSite}/>
    <Route path="/article/:slug" component={NewsSite}/>
    <Route path="/tag/:tag" component={NewsSite}/>
    <Route path="/search" component={NewsSite}/>
    <Route path="/about" component={NewsSite}/>
    <Route path="/contact" component={NewsSite}/>
    <Route path="/unsubscribe" component={NewsSite}/>
    <Route path="/admin" component={NewsSite}/>
    <Route path="/admin/:tab" component={NewsSite}/>
    <Route path="/404" component={NotFound}/>
    <Route component={NotFound}/>
  </Switch>;
}
export default function App(){return <ErrorBoundary><ThemeProvider defaultTheme="light"><TooltipProvider><Toaster/><Router/></TooltipProvider></ThemeProvider></ErrorBoundary>}
