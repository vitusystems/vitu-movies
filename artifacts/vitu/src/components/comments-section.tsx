import { useState, useEffect, useRef } from "react";
import { useUser, useAuth } from "@clerk/react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Separator } from "@/components/ui/separator";
import { MessageCircle, Trash2, CornerDownRight, Heart } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

const basePath = import.meta.env.BASE_URL.replace(/\/$/, "");

interface CommentReply {
  id: number;
  movieId: number;
  clerkUserId: string;
  userName: string;
  userAvatar: string | null;
  body: string;
  parentId: number | null;
  createdAt: string;
}

interface Comment extends CommentReply {
  replies: CommentReply[];
}

function timeAgo(dateStr: string) {
  const diff = Date.now() - new Date(dateStr).getTime();
  const s = Math.floor(diff / 1000);
  if (s < 60) return `${s}s ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  return `${d}d ago`;
}

function CommentItem({
  comment,
  onDelete,
  onReplyPosted,
  currentUserId,
  getToken,
  movieId,
}: {
  comment: Comment;
  onDelete: (id: number) => void;
  onReplyPosted: (reply: CommentReply, parentId: number) => void;
  currentUserId: string | null | undefined;
  getToken: () => Promise<string | null>;
  movieId: number;
}) {
  const { user } = useUser();
  const [showReplyBox, setShowReplyBox] = useState(false);
  const [replyText, setReplyText] = useState("");
  const [isPosting, setIsPosting] = useState(false);

  const handleReply = async () => {
    if (!replyText.trim()) return;
    setIsPosting(true);
    try {
      const token = await getToken();
      const res = await fetch(`${basePath}/api/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({
          movieId,
          body: replyText.trim(),
          parentId: comment.id,
          userName: user?.firstName || user?.emailAddresses?.[0]?.emailAddress?.split("@")[0] || "Vitu User",
          userAvatar: user?.imageUrl || null,
        }),
      });
      if (!res.ok) throw new Error("Failed");
      const reply = await res.json();
      onReplyPosted(reply, comment.id);
      setReplyText("");
      setShowReplyBox(false);
    } catch {
    } finally {
      setIsPosting(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex gap-3">
        <Avatar className="h-9 w-9 flex-shrink-0 border border-border/40">
          <AvatarImage src={comment.userAvatar ?? undefined} />
          <AvatarFallback className="bg-primary/20 text-primary text-xs font-bold">
            {comment.userName.charAt(0).toUpperCase()}
          </AvatarFallback>
        </Avatar>
        <div className="flex-1 min-w-0">
          <div className="bg-card/60 border border-border/40 rounded-xl px-4 py-3">
            <div className="flex items-center gap-2 mb-1">
              <span className="font-semibold text-sm">{comment.userName}</span>
              <span className="text-xs text-muted-foreground">{timeAgo(comment.createdAt)}</span>
            </div>
            <p className="text-sm text-foreground/90 whitespace-pre-wrap break-words">{comment.body}</p>
          </div>
          <div className="flex items-center gap-3 mt-1 px-2">
            {currentUserId && (
              <button
                className="text-xs text-muted-foreground hover:text-primary transition-colors flex items-center gap-1"
                onClick={() => setShowReplyBox(!showReplyBox)}
              >
                <CornerDownRight size={12} /> Reply
              </button>
            )}
            {currentUserId === comment.clerkUserId && (
              <button
                className="text-xs text-muted-foreground hover:text-destructive transition-colors flex items-center gap-1"
                onClick={() => onDelete(comment.id)}
              >
                <Trash2 size={12} /> Delete
              </button>
            )}
          </div>

          {showReplyBox && (
            <div className="mt-2 flex gap-2">
              <Textarea
                rows={2}
                placeholder="Write a reply..."
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                className="resize-none text-sm bg-background"
              />
              <div className="flex flex-col gap-1.5">
                <Button size="sm" onClick={handleReply} disabled={isPosting || !replyText.trim()} className="h-8 text-xs px-3">
                  {isPosting ? "..." : "Post"}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setShowReplyBox(false)} className="h-8 text-xs px-3">
                  Cancel
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Replies */}
      {comment.replies.length > 0 && (
        <div className="ml-12 space-y-3 border-l-2 border-border/30 pl-4">
          {comment.replies.map((reply) => (
            <div key={reply.id} className="flex gap-3">
              <Avatar className="h-7 w-7 flex-shrink-0 border border-border/40">
                <AvatarImage src={reply.userAvatar ?? undefined} />
                <AvatarFallback className="bg-primary/10 text-primary text-[10px] font-bold">
                  {reply.userName.charAt(0).toUpperCase()}
                </AvatarFallback>
              </Avatar>
              <div className="flex-1 min-w-0">
                <div className="bg-card/60 border border-border/40 rounded-xl px-3 py-2">
                  <div className="flex items-center gap-2 mb-1">
                    <span className="font-semibold text-xs">{reply.userName}</span>
                    <span className="text-xs text-muted-foreground">{timeAgo(reply.createdAt)}</span>
                  </div>
                  <p className="text-xs text-foreground/90 whitespace-pre-wrap break-words">{reply.body}</p>
                </div>
                {currentUserId === reply.clerkUserId && (
                  <div className="px-2 mt-1">
                    <button
                      className="text-xs text-muted-foreground hover:text-destructive transition-colors flex items-center gap-1"
                      onClick={() => onDelete(reply.id)}
                    >
                      <Trash2 size={11} /> Delete
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function CommentsSection({ movieId }: { movieId: number }) {
  const { user, isLoaded } = useUser();
  const { getToken, isSignedIn } = useAuth();
  const { toast } = useToast();
  const [comments, setComments] = useState<Comment[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [commentText, setCommentText] = useState("");
  const [isPosting, setIsPosting] = useState(false);

  useEffect(() => {
    fetch(`${basePath}/api/comments/${movieId}`)
      .then((r) => r.json())
      .then((data) => { setComments(Array.isArray(data) ? data : []); setIsLoading(false); })
      .catch(() => setIsLoading(false));
  }, [movieId]);

  const handlePost = async () => {
    if (!commentText.trim()) return;
    setIsPosting(true);
    try {
      const token = await getToken();
      const res = await fetch(`${basePath}/api/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({
          movieId,
          body: commentText.trim(),
          userName: user?.firstName || user?.emailAddresses?.[0]?.emailAddress?.split("@")[0] || "Vitu User",
          userAvatar: user?.imageUrl || null,
        }),
      });
      if (!res.ok) throw new Error("Failed");
      const newComment: Comment = { ...(await res.json()), replies: [] };
      setComments((prev) => [newComment, ...prev]);
      setCommentText("");
    } catch {
      toast({ title: "Failed to post comment", variant: "destructive" });
    } finally {
      setIsPosting(false);
    }
  };

  const handleDelete = async (id: number) => {
    try {
      const token = await getToken();
      await fetch(`${basePath}/api/comments/${id}`, {
        method: "DELETE",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      setComments((prev) =>
        prev
          .filter((c) => c.id !== id)
          .map((c) => ({ ...c, replies: c.replies.filter((r) => r.id !== id) }))
      );
    } catch {
      toast({ title: "Failed to delete comment", variant: "destructive" });
    }
  };

  const handleReplyPosted = (reply: CommentReply, parentId: number) => {
    setComments((prev) =>
      prev.map((c) => c.id === parentId ? { ...c, replies: [...c.replies, reply] } : c)
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2">
        <MessageCircle size={20} className="text-primary" />
        <h3 className="text-lg font-semibold">Comments</h3>
        <span className="text-sm text-muted-foreground">({comments.length})</span>
      </div>

      {/* Post box */}
      {isLoaded && isSignedIn ? (
        <div className="flex gap-3">
          <Avatar className="h-9 w-9 flex-shrink-0 border border-border/40">
            <AvatarImage src={user?.imageUrl} />
            <AvatarFallback className="bg-primary/20 text-primary text-xs font-bold">
              {(user?.firstName || "U").charAt(0).toUpperCase()}
            </AvatarFallback>
          </Avatar>
          <div className="flex-1 space-y-2">
            <Textarea
              rows={3}
              placeholder="Share your thoughts..."
              value={commentText}
              onChange={(e) => setCommentText(e.target.value)}
              className="resize-none bg-background border-border/50 focus:border-primary/50"
            />
            <div className="flex justify-end">
              <Button
                size="sm"
                onClick={handlePost}
                disabled={isPosting || !commentText.trim()}
                className="gap-2"
              >
                <MessageCircle size={14} />
                {isPosting ? "Posting..." : "Post Comment"}
              </Button>
            </div>
          </div>
        </div>
      ) : (
        <div className="p-4 rounded-xl border border-border/40 bg-card/50 text-center">
          <p className="text-sm text-muted-foreground">
            <a href="/sign-in" className="text-primary hover:underline">Sign in</a> to join the conversation
          </p>
        </div>
      )}

      <Separator className="border-border/30" />

      {/* Comments list */}
      {isLoading ? (
        <div className="space-y-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="flex gap-3 animate-pulse">
              <div className="h-9 w-9 rounded-full bg-muted flex-shrink-0" />
              <div className="flex-1 space-y-2">
                <div className="h-4 w-32 bg-muted rounded" />
                <div className="h-12 bg-muted rounded-xl" />
              </div>
            </div>
          ))}
        </div>
      ) : comments.length === 0 ? (
        <div className="text-center py-12 text-muted-foreground">
          <MessageCircle size={32} className="mx-auto mb-3 opacity-30" />
          <p className="text-sm">Be the first to comment!</p>
        </div>
      ) : (
        <div className="space-y-6">
          {comments.map((comment) => (
            <CommentItem
              key={comment.id}
              comment={comment}
              onDelete={handleDelete}
              onReplyPosted={handleReplyPosted}
              currentUserId={user?.id}
              getToken={getToken}
              movieId={movieId}
            />
          ))}
        </div>
      )}
    </div>
  );
}
