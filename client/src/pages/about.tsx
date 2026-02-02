import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Zap, Target, Bot, Calendar, Building2 } from "lucide-react";

export default function About() {
  return (
    <div className="p-8 max-w-4xl mx-auto">
      <div className="mb-8">
        <h1 className="text-3xl font-bold mb-2" data-testid="text-about-title">About Nexus-Lease</h1>
        <p className="text-muted-foreground">Our mission and how it works</p>
      </div>

      <Card className="mb-8 border-primary/30">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Target className="h-5 w-5 text-primary" />
            The Mission
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 text-muted-foreground">
          <p className="text-lg text-foreground font-medium">
            Nexus-Lease is a virtual scheduling assistant for vacant units.
          </p>
          <p>
            Property managers spend hours every day fielding calls and texts from prospects, 
            going back and forth on availability, and coordinating with leasing agents—all just 
            to schedule a 15-minute showing. It's necessary but tedious work that doesn't require 
            human judgment.
          </p>
          <p>
            <strong className="text-foreground">The goal:</strong> Automate something that takes a lot of time for 
            property managers but doesn't add a lot of value—scheduling showings between leasing 
            agents and prospective tenants.
          </p>
        </CardContent>
      </Card>

      <Card className="mb-8">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Zap className="h-5 w-5 text-chart-3" />
            What Nexus-Lease Does
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid gap-6">
            <div className="flex gap-4">
              <div className="h-10 w-10 rounded-lg bg-primary/10 flex items-center justify-center flex-shrink-0">
                <Building2 className="h-5 w-5 text-primary" />
              </div>
              <div>
                <h3 className="font-semibold mb-1">Centralizes Lead Activity</h3>
                <p className="text-muted-foreground text-sm">
                  All inbound leads flow into one place—regardless of whether someone texts, calls, 
                  or submits through Zillow, Apartments.com, or Facebook.
                </p>
              </div>
            </div>

            <div className="flex gap-4">
              <div className="h-10 w-10 rounded-lg bg-chart-3/10 flex items-center justify-center flex-shrink-0">
                <Bot className="h-5 w-5 text-chart-3" />
              </div>
              <div>
                <h3 className="font-semibold mb-1">Automates the Conversation</h3>
                <p className="text-muted-foreground text-sm">
                  An AI coordinator handles the "when are you free?" back-and-forth, qualifying 
                  prospects and matching them with available units and times.
                </p>
              </div>
            </div>

            <div className="flex gap-4">
              <div className="h-10 w-10 rounded-lg bg-accent/10 flex items-center justify-center flex-shrink-0">
                <Calendar className="h-5 w-5 text-accent" />
              </div>
              <div>
                <h3 className="font-semibold mb-1">Books Showings Directly</h3>
                <p className="text-muted-foreground text-sm">
                  Confirmed appointments land directly on leasing agents' calendars—synced back 
                  to your Property Management System automatically.
                </p>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>The Bottom Line</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-muted-foreground">
            <strong className="text-foreground">Free property managers from scheduling grunt work</strong> so 
            they can focus on closing leases and managing properties. The AI coordinator is the 
            star of the show—everything else exists to support it doing its job well.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
