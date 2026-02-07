import { useState } from "react";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import {
  Zap,
  Calendar,
  MessageSquare,
  Users,
  Shield,
  Clock,
  ArrowRight,
  Building2,
  Wrench,
  Car,
  Package,
  CheckCircle2,
  Bot,
  BarChart3,
  Phone,
} from "lucide-react";

export default function LandingPage() {
  const [contactOpen, setContactOpen] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formData, setFormData] = useState({ name: "", email: "", company: "", message: "" });
  const [error, setError] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const res = await fetch("/api/public/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formData),
      });
      if (!res.ok) throw new Error("Failed to submit");
      setSubmitted(true);
      setFormData({ name: "", email: "", company: "", message: "" });
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-white">
      {/* Navigation */}
      <nav className="sticky top-0 z-50 bg-white/80 backdrop-blur-md border-b border-gray-100" data-testid="nav-bar">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16">
            <div className="flex items-center gap-2">
              <div className="h-9 w-9 rounded-lg bg-gradient-to-br from-blue-600 to-indigo-700 flex items-center justify-center">
                <Zap className="h-5 w-5 text-white" />
              </div>
              <span className="text-xl font-bold tracking-tight bg-gradient-to-r from-blue-700 to-indigo-700 bg-clip-text text-transparent">
                NEXUS LEASE
              </span>
            </div>
            <div className="flex items-center gap-3">
              <Button
                variant="outline"
                onClick={() => setContactOpen(true)}
                data-testid="button-contact-sales-nav"
              >
                Contact Sales
              </Button>
              <Link href="/login">
                <Button data-testid="button-login-nav">Log In</Button>
              </Link>
            </div>
          </div>
        </div>
      </nav>

      {/* Hero Section */}
      <section className="relative overflow-hidden" data-testid="section-hero">
        <div className="absolute inset-0 bg-gradient-to-br from-blue-50 via-indigo-50 to-white" />
        <div className="absolute top-0 right-0 w-1/2 h-full opacity-10">
          <div className="absolute top-20 right-20 w-72 h-72 bg-blue-400 rounded-full blur-3xl" />
          <div className="absolute bottom-20 right-40 w-56 h-56 bg-indigo-400 rounded-full blur-3xl" />
        </div>
        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-24 lg:py-32">
          <div className="max-w-3xl">
            <h2 className="text-5xl sm:text-6xl lg:text-7xl font-extrabold tracking-tight text-blue-900 mb-6" data-testid="text-nexus-lease-body">
              NEXUS LEASE
            </h2>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-100 text-blue-700 text-sm font-medium mb-6">
              <Bot className="h-4 w-4" />
              AI-Powered Property Management
            </div>
            <h1 className="text-4xl sm:text-5xl lg:text-6xl font-bold text-gray-900 leading-tight tracking-tight" data-testid="text-hero-headline">
              The AI Concierge Platform for{" "}
              <span className="bg-gradient-to-r from-blue-600 to-indigo-600 bg-clip-text text-transparent">
                Modern Landlords
              </span>
            </h1>
            <p className="mt-6 text-lg sm:text-xl text-gray-600 leading-relaxed max-w-2xl" data-testid="text-hero-subheadline">
              Simplify your admin burden and elevate your tenant experience with an intelligent concierge
              that handles scheduling, communications, and more — so your team can focus on what matters.
            </p>
            <div className="mt-10 flex flex-col sm:flex-row gap-4">
              <Button
                size="lg"
                className="text-base px-8 py-6 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 shadow-lg shadow-blue-200"
                onClick={() => setContactOpen(true)}
                data-testid="button-contact-sales-hero"
              >
                Contact Sales
                <ArrowRight className="ml-2 h-5 w-5" />
              </Button>
              <Link href="/login">
                <Button size="lg" variant="outline" className="text-base px-8 py-6 w-full sm:w-auto" data-testid="button-login-hero">
                  Log In
                </Button>
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Flagship Product Section */}
      <section className="py-20 lg:py-28 bg-white" data-testid="section-flagship">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-3xl mx-auto mb-16">
            <h2 className="text-3xl sm:text-4xl font-bold text-gray-900 tracking-tight" data-testid="text-flagship-headline">
              Your AI-Powered Leasing Assistant
            </h2>
            <p className="mt-4 text-lg text-gray-600">
              Our flagship product is an intelligent front-end that converts leads into tenants
              by delivering a seamless, consistent booking experience for every prospect — 24/7.
            </p>
          </div>

          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-8">
            <Card className="border border-gray-200 bg-white shadow-md hover:shadow-lg transition-shadow" data-testid="card-feature-scheduling">
              <CardContent className="p-8">
                <div className="h-12 w-12 rounded-xl bg-blue-100 flex items-center justify-center mb-5">
                  <Calendar className="h-6 w-6 text-blue-600" />
                </div>
                <h3 className="text-lg font-semibold text-gray-900 mb-2">Smart Scheduling</h3>
                <p className="text-gray-600">
                  Automatically generates available tour times from your agents' schedules.
                  No more back-and-forth emails or phone tag to coordinate showings.
                </p>
              </CardContent>
            </Card>

            <Card className="border border-gray-200 bg-white shadow-md hover:shadow-lg transition-shadow" data-testid="card-feature-chatbot">
              <CardContent className="p-8">
                <div className="h-12 w-12 rounded-xl bg-indigo-100 flex items-center justify-center mb-5">
                  <MessageSquare className="h-6 w-6 text-indigo-600" />
                </div>
                <h3 className="text-lg font-semibold text-gray-900 mb-2">AI Chat Concierge</h3>
                <p className="text-gray-600">
                  A friendly chatbot guides prospects through property search, answers questions,
                  and books tours — creating a consistent experience every time.
                </p>
              </CardContent>
            </Card>

            <Card className="border border-gray-200 bg-white shadow-md hover:shadow-lg transition-shadow" data-testid="card-feature-double-booking">
              <CardContent className="p-8">
                <div className="h-12 w-12 rounded-xl bg-emerald-100 flex items-center justify-center mb-5">
                  <Shield className="h-6 w-6 text-emerald-600" />
                </div>
                <h3 className="text-lg font-semibold text-gray-900 mb-2">No Double-Bookings</h3>
                <p className="text-gray-600">
                  Real-time availability tracking with intelligent soft locks prevents scheduling
                  conflicts — even when multiple prospects are booking simultaneously.
                </p>
              </CardContent>
            </Card>

            <Card className="border border-gray-200 bg-white shadow-md hover:shadow-lg transition-shadow" data-testid="card-feature-notifications">
              <CardContent className="p-8">
                <div className="h-12 w-12 rounded-xl bg-amber-100 flex items-center justify-center mb-5">
                  <Phone className="h-6 w-6 text-amber-600" />
                </div>
                <h3 className="text-lg font-semibold text-gray-900 mb-2">Instant Notifications</h3>
                <p className="text-gray-600">
                  Both prospects and agents receive immediate email and SMS confirmations.
                  Everyone stays informed with zero manual effort from your team.
                </p>
              </CardContent>
            </Card>

            <Card className="border border-gray-200 bg-white shadow-md hover:shadow-lg transition-shadow" data-testid="card-feature-superpower">
              <CardContent className="p-8">
                <div className="h-12 w-12 rounded-xl bg-purple-100 flex items-center justify-center mb-5">
                  <Users className="h-6 w-6 text-purple-600" />
                </div>
                <h3 className="text-lg font-semibold text-gray-900 mb-2">Supercharge Your Staff</h3>
                <p className="text-gray-600">
                  Free your leasing agents from phone tag and scheduling logistics.
                  They can focus on what they do best — showing properties and closing leases.
                </p>
              </CardContent>
            </Card>

            <Card className="border border-gray-200 bg-white shadow-md hover:shadow-lg transition-shadow" data-testid="card-feature-analytics">
              <CardContent className="p-8">
                <div className="h-12 w-12 rounded-xl bg-rose-100 flex items-center justify-center mb-5">
                  <BarChart3 className="h-6 w-6 text-rose-600" />
                </div>
                <h3 className="text-lg font-semibold text-gray-900 mb-2">Lead Tracking</h3>
                <p className="text-gray-600">
                  Every prospect interaction is tracked from first contact to signed lease.
                  Understand your pipeline and never let a hot lead go cold.
                </p>
              </CardContent>
            </Card>
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section className="py-20 lg:py-28 bg-gray-50" data-testid="section-how-it-works">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-3xl mx-auto mb-16">
            <h2 className="text-3xl sm:text-4xl font-bold text-gray-900 tracking-tight" data-testid="text-how-headline">
              Up and Running in Three Steps
            </h2>
            <p className="mt-4 text-lg text-gray-600">
              Getting started is straightforward. We handle the complexity so you don't have to.
            </p>
          </div>

          <div className="grid md:grid-cols-3 gap-8 lg:gap-12">
            <div className="text-center" data-testid="step-connect">
              <div className="mx-auto h-16 w-16 rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-600 flex items-center justify-center mb-6 shadow-lg shadow-blue-200">
                <Building2 className="h-8 w-8 text-white" />
              </div>
              <div className="text-sm font-semibold text-blue-600 mb-2">Step 1</div>
              <h3 className="text-xl font-bold text-gray-900 mb-3">Connect Your Properties</h3>
              <p className="text-gray-600">
                Add your properties, units, and agent schedules. We integrate with your existing
                property management system to stay in sync.
              </p>
            </div>

            <div className="text-center" data-testid="step-ai-handles">
              <div className="mx-auto h-16 w-16 rounded-2xl bg-gradient-to-br from-indigo-600 to-purple-600 flex items-center justify-center mb-6 shadow-lg shadow-indigo-200">
                <Bot className="h-8 w-8 text-white" />
              </div>
              <div className="text-sm font-semibold text-indigo-600 mb-2">Step 2</div>
              <h3 className="text-xl font-bold text-gray-900 mb-3">AI Handles Scheduling</h3>
              <p className="text-gray-600">
                Our AI concierge engages prospects on your website, answers their questions,
                and books tours automatically based on real-time availability.
              </p>
            </div>

            <div className="text-center" data-testid="step-convert">
              <div className="mx-auto h-16 w-16 rounded-2xl bg-gradient-to-br from-purple-600 to-pink-600 flex items-center justify-center mb-6 shadow-lg shadow-purple-200">
                <CheckCircle2 className="h-8 w-8 text-white" />
              </div>
              <div className="text-sm font-semibold text-purple-600 mb-2">Step 3</div>
              <h3 className="text-xl font-bold text-gray-900 mb-3">Convert More Leads</h3>
              <p className="text-gray-600">
                Prospects get instant responses any time of day. Your agents show up prepared
                with prospect preferences in hand. More tours, more leases.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Time Savings Section */}
      <section className="py-20 lg:py-28 bg-white" data-testid="section-time-savings">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid lg:grid-cols-2 gap-16 items-center">
            <div>
              <h2 className="text-3xl sm:text-4xl font-bold text-gray-900 tracking-tight" data-testid="text-savings-headline">
                Stop Losing Leads to Slow Response Times
              </h2>
              <p className="mt-6 text-lg text-gray-600">
                The average leasing office takes over 24 hours to respond to a prospect inquiry.
                By then, they've already found somewhere else. Nexus responds instantly — at 2 AM,
                on weekends, on holidays.
              </p>
              <ul className="mt-8 space-y-4">
                {[
                  "Respond to inquiries in seconds, not hours",
                  "Eliminate phone tag between prospects and agents",
                  "Reduce no-shows with automated confirmations",
                  "Handle multiple prospects simultaneously",
                  "Consistent experience for every single lead",
                ].map((item, i) => (
                  <li key={i} className="flex items-start gap-3">
                    <CheckCircle2 className="h-5 w-5 text-emerald-500 mt-0.5 flex-shrink-0" />
                    <span className="text-gray-700">{item}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="grid grid-cols-2 gap-6">
              <div className="p-6 rounded-2xl bg-blue-50 text-center" data-testid="stat-response-time">
                <Clock className="h-8 w-8 text-blue-600 mx-auto mb-3" />
                <div className="text-3xl font-bold text-gray-900">&lt; 10s</div>
                <div className="text-sm text-gray-600 mt-1">Average Response Time</div>
              </div>
              <div className="p-6 rounded-2xl bg-indigo-50 text-center" data-testid="stat-availability">
                <Calendar className="h-8 w-8 text-indigo-600 mx-auto mb-3" />
                <div className="text-3xl font-bold text-gray-900">24/7</div>
                <div className="text-sm text-gray-600 mt-1">Always Available</div>
              </div>
              <div className="p-6 rounded-2xl bg-emerald-50 text-center" data-testid="stat-double-bookings">
                <Shield className="h-8 w-8 text-emerald-600 mx-auto mb-3" />
                <div className="text-3xl font-bold text-gray-900">0</div>
                <div className="text-sm text-gray-600 mt-1">Double-Bookings</div>
              </div>
              <div className="p-6 rounded-2xl bg-purple-50 text-center" data-testid="stat-coordination">
                <Users className="h-8 w-8 text-purple-600 mx-auto mb-3" />
                <div className="text-3xl font-bold text-gray-900">80%</div>
                <div className="text-sm text-gray-600 mt-1">Less Coordination Time</div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Future Vision */}
      <section className="py-20 lg:py-28 bg-gradient-to-br from-gray-900 to-blue-900" data-testid="section-future">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-3xl mx-auto mb-16">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-500/20 text-blue-300 text-sm font-medium mb-6">
              Coming Soon
            </div>
            <h2 className="text-3xl sm:text-4xl font-bold text-white tracking-tight" data-testid="text-future-headline">
              A Complete AI Platform for Property Management
            </h2>
            <p className="mt-4 text-lg text-blue-200">
              Tour scheduling is just the beginning. We're building an entire suite of AI-powered
              tools to handle the repetitive work that bogs down property managers every day.
            </p>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
            <Card className="bg-white/15 border-white/30 backdrop-blur-md hover:bg-white/25 transition-colors" data-testid="card-future-maintenance">
              <CardContent className="p-8">
                <Wrench className="h-8 w-8 text-blue-200 mb-4 shadow-sm" />
                <h3 className="text-lg font-bold text-white mb-2 drop-shadow-sm">AI Maintenance Requests</h3>
                <p className="text-white font-medium leading-relaxed">
                  Tenants describe issues in plain language. AI triages, prioritizes, and
                  dispatches the right vendor — before you even see the ticket.
                </p>
              </CardContent>
            </Card>

            <Card className="bg-white/15 border-white/30 backdrop-blur-md hover:bg-white/25 transition-colors" data-testid="card-future-parking">
              <CardContent className="p-8">
                <Car className="h-8 w-8 text-indigo-200 mb-4 shadow-sm" />
                <h3 className="text-lg font-bold text-white mb-2 drop-shadow-sm">Parking Logistics</h3>
                <p className="text-white font-medium leading-relaxed">
                  Manage parking assignments, guest passes, and violations with AI assistance.
                  Handle complaints and reassignments without the headache.
                </p>
              </CardContent>
            </Card>

            <Card className="bg-white/15 border-white/30 backdrop-blur-md hover:bg-white/25 transition-colors" data-testid="card-future-packages">
              <CardContent className="p-8">
                <Package className="h-8 w-8 text-purple-200 mb-4 shadow-sm" />
                <h3 className="text-lg font-bold text-white mb-2 drop-shadow-sm">Package Management</h3>
                <p className="text-white font-medium leading-relaxed">
                  Automated package logging, tenant notifications, and pickup tracking.
                  No more overflowing mailrooms or missing deliveries.
                </p>
              </CardContent>
            </Card>
          </div>
        </div>
      </section>

      {/* CTA Section */}
      <section className="py-20 lg:py-28 bg-white" data-testid="section-cta">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <h2 className="text-3xl sm:text-4xl font-bold text-gray-900 tracking-tight">
            Ready to Modernize Your Leasing Process?
          </h2>
          <p className="mt-4 text-lg text-gray-600 max-w-2xl mx-auto">
            Join forward-thinking property managers who are using AI to fill vacancies faster
            and deliver a better experience for prospective tenants.
          </p>
          <div className="mt-10 flex flex-col sm:flex-row gap-4 justify-center">
            <Button
              size="lg"
              className="text-base px-10 py-6 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 shadow-lg shadow-blue-200"
              onClick={() => setContactOpen(true)}
              data-testid="button-contact-sales-cta"
            >
              Contact Sales
              <ArrowRight className="ml-2 h-5 w-5" />
            </Button>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-gray-200 bg-gray-50 py-12" data-testid="footer">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col md:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <div className="h-8 w-8 rounded-lg bg-gradient-to-br from-blue-600 to-indigo-700 flex items-center justify-center">
                <Zap className="h-4 w-4 text-white" />
              </div>
              <span className="text-lg font-bold tracking-tight bg-gradient-to-r from-blue-700 to-indigo-700 bg-clip-text text-transparent">
                NEXUS LEASE
              </span>
            </div>
            <div className="flex items-center gap-6 text-sm text-gray-500">
              <button onClick={() => setContactOpen(true)} className="hover:text-gray-700 transition-colors" data-testid="link-contact-footer">
                Contact Sales
              </button>
              <Link href="/login" className="hover:text-gray-700 transition-colors">
                <span data-testid="link-login-footer">Log In</span>
              </Link>
            </div>
            <p className="text-sm text-gray-400">&copy; {new Date().getFullYear()} Nexus Lease. All rights reserved.</p>
          </div>
        </div>
      </footer>

      {/* Contact Sales Modal */}
      <Dialog open={contactOpen} onOpenChange={(open) => { setContactOpen(open); if (!open) setSubmitted(false); }}>
        <DialogContent className="sm:max-w-md" data-testid="modal-contact-sales">
          <DialogHeader>
            <DialogTitle className="text-xl">Contact Our Sales Team</DialogTitle>
            <DialogDescription>
              Tell us about your properties and we'll show you how Nexus can help.
            </DialogDescription>
          </DialogHeader>

          {submitted ? (
            <div className="py-8 text-center" data-testid="contact-success">
              <CheckCircle2 className="h-12 w-12 text-emerald-500 mx-auto mb-4" />
              <h3 className="text-lg font-semibold text-gray-900 mb-2">Thank You!</h3>
              <p className="text-gray-600">
                We've received your message and will be in touch within one business day.
              </p>
              <Button className="mt-6" onClick={() => setContactOpen(false)} data-testid="button-close-success">
                Close
              </Button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4" data-testid="form-contact">
              <div>
                <Label htmlFor="name">Name *</Label>
                <Input
                  id="name"
                  required
                  value={formData.name}
                  onChange={(e) => setFormData(prev => ({ ...prev, name: e.target.value }))}
                  placeholder="Your full name"
                  data-testid="input-name"
                />
              </div>
              <div>
                <Label htmlFor="email">Email *</Label>
                <Input
                  id="email"
                  type="email"
                  required
                  value={formData.email}
                  onChange={(e) => setFormData(prev => ({ ...prev, email: e.target.value }))}
                  placeholder="you@company.com"
                  data-testid="input-email"
                />
              </div>
              <div>
                <Label htmlFor="company">Company</Label>
                <Input
                  id="company"
                  value={formData.company}
                  onChange={(e) => setFormData(prev => ({ ...prev, company: e.target.value }))}
                  placeholder="Your property management company"
                  data-testid="input-company"
                />
              </div>
              <div>
                <Label htmlFor="message">Message *</Label>
                <Textarea
                  id="message"
                  required
                  value={formData.message}
                  onChange={(e) => setFormData(prev => ({ ...prev, message: e.target.value }))}
                  placeholder="Tell us about your properties and what you're looking for..."
                  rows={4}
                  data-testid="input-message"
                />
              </div>
              {error && <p className="text-sm text-red-600" data-testid="text-error">{error}</p>}
              <Button type="submit" className="w-full" disabled={submitting} data-testid="button-submit-contact">
                {submitting ? "Sending..." : "Send Message"}
              </Button>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
