import { useEffect, useState, useRef } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useSession } from "@/lib/session";
import { useToast } from "@/hooks/use-toast";

export function AuthModal() {
  const { isAuthModalOpen, login, user } = useSession();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const { toast } = useToast();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name || !phone) {
      toast({ title: "Please fill all fields", variant: "destructive" });
      return;
    }
    
    setIsLoading(true);
    try {
      await login(name, phone);
      toast({ title: "Welcome to Vitu Movies" });
    } catch (error) {
      toast({ title: "Something went wrong", variant: "destructive" });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Dialog open={isAuthModalOpen && !user} onOpenChange={() => {}}>
      <DialogContent className="sm:max-w-md bg-card border-border hide-close-button">
        <DialogHeader>
          <DialogTitle className="text-2xl font-bold text-primary">Join Vitu</DialogTitle>
          <DialogDescription className="text-muted-foreground">
            Enter your details to start watching premium African cinema.
          </DialogDescription>
        </DialogHeader>
        
        <form onSubmit={handleSubmit} className="space-y-4 py-4">
          <div className="space-y-2">
            <Label htmlFor="name">Full Name</Label>
            <Input 
              id="name" 
              placeholder="e.g. John Doe" 
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="bg-background"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="phone">Phone Number (MTN/Airtel)</Label>
            <Input 
              id="phone" 
              placeholder="e.g. 0770000000" 
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="bg-background"
            />
          </div>
          
          <Button type="submit" className="w-full mt-6" disabled={isLoading}>
            {isLoading ? "Joining..." : "Start Watching"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}