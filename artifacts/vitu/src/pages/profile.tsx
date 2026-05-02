import { useState, useEffect, useRef } from "react";
import { useUser, Show } from "@clerk/react";
import { Redirect } from "wouter";
import { Layout } from "@/components/layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { Crown, Camera, Save, Mail, Loader2 } from "lucide-react";
import { motion } from "framer-motion";

export default function Profile() {
  return (
    <>
      <Show when="signed-out">
        <Redirect to="/sign-in" />
      </Show>
      <Show when="signed-in">
        <ProfileContent />
      </Show>
    </>
  );
}

function ProfileContent() {
  const { user, isLoaded } = useUser();
  const { toast } = useToast();
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (user) {
      setFirstName(user.firstName ?? "");
      setLastName(user.lastName ?? "");
    }
  }, [user]);

  const handleAvatarClick = () => fileInputRef.current?.click();

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !user) return;
    setIsUploadingAvatar(true);
    try {
      await user.setProfileImage({ file });
      toast({ title: "Profile picture updated!" });
    } catch (err: any) {
      const msg = err?.errors?.[0]?.message ?? err?.message ?? "Upload failed";
      toast({ title: msg, variant: "destructive" });
    } finally {
      setIsUploadingAvatar(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleSaveProfile = async () => {
    if (!user) return;
    setIsSaving(true);
    try {
      await user.update({
        firstName: firstName.trim() || undefined,
        lastName: lastName.trim() || undefined,
      });
      toast({ title: "Profile updated successfully" });
    } catch (err: any) {
      const msg = err?.errors?.[0]?.longMessage
        ?? err?.errors?.[0]?.message
        ?? err?.message
        ?? "Failed to update profile";
      toast({ title: msg, variant: "destructive" });
    } finally {
      setIsSaving(false);
    }
  };

  if (!isLoaded) {
    return (
      <Layout>
        <div className="container mx-auto px-4 py-12 max-w-2xl space-y-6">
          <Skeleton className="h-10 w-48" />
          <Skeleton className="h-64 w-full rounded-xl" />
        </div>
      </Layout>
    );
  }

  const displayName = user?.firstName
    ? `${user.firstName} ${user.lastName ?? ""}`.trim()
    : user?.emailAddresses?.[0]?.emailAddress?.split("@")[0] ?? "Vitu User";
  const initials = (displayName.charAt(0) ?? "V").toUpperCase();
  const email = user?.emailAddresses?.[0]?.emailAddress ?? "";

  return (
    <Layout>
      <div className="container mx-auto px-4 md:px-8 py-10 max-w-2xl">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4 }}
          className="space-y-6"
        >
          <div>
            <h1 className="text-3xl font-bold tracking-tight">My Profile</h1>
            <p className="text-muted-foreground mt-1">Manage your account settings and preferences</p>
          </div>

          <Card className="border-border/50 bg-card">
            <CardHeader>
              <CardTitle>Account Info</CardTitle>
              <CardDescription>Update your name and profile picture</CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              {/* Avatar with file upload */}
              <div className="flex items-center gap-5">
                <div className="relative">
                  <Avatar className="h-20 w-20 border-2 border-primary/30 shadow-[0_0_20px_rgba(74,222,128,0.15)]">
                    <AvatarImage src={user?.imageUrl} />
                    <AvatarFallback className="bg-primary/20 text-primary text-2xl font-bold">
                      {initials}
                    </AvatarFallback>
                  </Avatar>
                  <button
                    onClick={handleAvatarClick}
                    disabled={isUploadingAvatar}
                    className="absolute -bottom-1 -right-1 bg-primary rounded-full p-1.5 hover:bg-primary/90 transition-colors disabled:opacity-60"
                    title="Change profile photo"
                  >
                    {isUploadingAvatar
                      ? <Loader2 size={12} className="text-primary-foreground animate-spin" />
                      : <Camera size={12} className="text-primary-foreground" />
                    }
                  </button>
                  <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={handleFileChange} />
                </div>
                <div className="flex-1">
                  <p className="font-semibold text-lg">{displayName}</p>
                  <p className="text-sm text-muted-foreground flex items-center gap-1">
                    <Mail size={12} /> {email}
                  </p>
                  <p className="text-xs text-muted-foreground mt-1">
                    {isUploadingAvatar ? "Uploading photo..." : "Click the camera icon to change your photo"}
                  </p>
                </div>
              </div>

              {/* Name Fields */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="firstName">First Name</Label>
                  <Input
                    id="firstName"
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    className="bg-background"
                    placeholder="First name"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="lastName">Last Name</Label>
                  <Input
                    id="lastName"
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    className="bg-background"
                    placeholder="Last name"
                  />
                </div>
              </div>

              <Button onClick={handleSaveProfile} disabled={isSaving} className="w-full sm:w-auto gap-2">
                {isSaving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
                {isSaving ? "Saving..." : "Save Changes"}
              </Button>
            </CardContent>
          </Card>

          {/* Email Info */}
          <Card className="border-border/50 bg-card">
            <CardHeader>
              <CardTitle>Email Address</CardTitle>
              <CardDescription>Your verified email addresses</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="flex items-center justify-between py-2 px-3 rounded-lg bg-background border border-border/50">
                <div className="flex items-center gap-3">
                  <Mail size={16} className="text-muted-foreground" />
                  <span className="text-sm font-medium">{email}</span>
                </div>
                {user?.emailAddresses?.[0]?.verification?.status === "verified" && (
                  <Badge className="bg-primary/20 text-primary border-none text-xs">Verified</Badge>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Subscription */}
          <Card className="border-primary/20 bg-card relative overflow-hidden">
            <div className="absolute inset-0 bg-primary/5 pointer-events-none" />
            <div className="absolute -top-16 -right-16 w-48 h-48 bg-primary/10 blur-[60px] rounded-full pointer-events-none" />
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Crown size={18} className="text-primary" />
                Subscription
              </CardTitle>
              <CardDescription>Your current plan and access level</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="flex items-center justify-between">
                <div>
                  <p className="font-semibold text-muted-foreground">Free Tier</p>
                  <p className="text-xs text-muted-foreground mt-0.5">Watch free movies in the library</p>
                </div>
                <a href="/subscribe">
                  <Button size="sm" className="shadow-[0_0_12px_rgba(74,222,128,0.2)]">Upgrade</Button>
                </a>
              </div>
            </CardContent>
          </Card>
        </motion.div>
      </div>
    </Layout>
  );
}
