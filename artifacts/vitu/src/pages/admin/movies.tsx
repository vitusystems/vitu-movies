import { useState } from "react";
import { useListMovies, useCreateMovie, useUpdateMovie, useDeleteMovie, useListGenres } from "@workspace/api-client-react";
import { AdminLayout } from "@/components/admin-layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Plus, Edit, Trash2, Search, Check, X } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { Badge } from "@/components/ui/badge";
import { useQueryClient } from "@tanstack/react-query";

export default function AdminMovies() {
  const [search, setSearch] = useState("");
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const { data: moviesData, isLoading } = useListMovies({ search, limit: 100 });
  const createMutation = useCreateMovie();
  const updateMutation = useUpdateMovie();
  const deleteMutation = useDeleteMovie();

  const defaultMovieForm = {
    title: "",
    description: "",
    imageUrl: "",
    videoUrl: "",
    genre: "",
    year: new Date().getFullYear(),
    rating: "PG",
    duration: "120 min",
    isFree: false,
    isFeatured: false
  };

  const [formData, setFormData] = useState(defaultMovieForm);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await createMutation.mutateAsync({ data: formData });
      setIsCreateOpen(false);
      setFormData(defaultMovieForm);
      toast({ title: "Movie created successfully" });
      queryClient.invalidateQueries({ queryKey: ["/api/movies"] });
    } catch (error) {
      toast({ title: "Failed to create movie", variant: "destructive" });
    }
  };

  const handleEditOpen = (movie: any) => {
    setFormData({
      title: movie.title,
      description: movie.description,
      imageUrl: movie.imageUrl,
      videoUrl: movie.videoUrl,
      genre: movie.genre,
      year: movie.year,
      rating: movie.rating,
      duration: movie.duration,
      isFree: movie.isFree,
      isFeatured: movie.isFeatured
    });
    setEditingId(movie.id);
    setIsEditOpen(true);
  };

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingId) return;
    try {
      await updateMutation.mutateAsync({ id: editingId, data: formData });
      setIsEditOpen(false);
      setEditingId(null);
      toast({ title: "Movie updated successfully" });
      queryClient.invalidateQueries({ queryKey: ["/api/movies"] });
    } catch (error) {
      toast({ title: "Failed to update movie", variant: "destructive" });
    }
  };

  const handleDelete = async (id: number) => {
    if (confirm("Are you sure you want to delete this movie?")) {
      try {
        await deleteMutation.mutateAsync({ id });
        toast({ title: "Movie deleted successfully" });
        queryClient.invalidateQueries({ queryKey: ["/api/movies"] });
      } catch (error) {
        toast({ title: "Failed to delete movie", variant: "destructive" });
      }
    }
  };

  const renderForm = (onSubmit: (e: React.FormEvent) => void, submitText: string, isPending: boolean) => (
    <form onSubmit={onSubmit} className="space-y-4">
      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label>Title</Label>
          <Input 
            required 
            value={formData.title} 
            onChange={e => setFormData({...formData, title: e.target.value})} 
          />
        </div>
        <div className="space-y-2">
          <Label>Genre</Label>
          <Input 
            required 
            value={formData.genre} 
            onChange={e => setFormData({...formData, genre: e.target.value})} 
          />
        </div>
      </div>
      
      <div className="space-y-2">
        <Label>Description</Label>
        <Textarea 
          required 
          value={formData.description} 
          onChange={e => setFormData({...formData, description: e.target.value})} 
          rows={3}
        />
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label>Image URL (Poster)</Label>
          <Input 
            required 
            value={formData.imageUrl} 
            onChange={e => setFormData({...formData, imageUrl: e.target.value})} 
          />
        </div>
        <div className="space-y-2">
          <Label>Video URL</Label>
          <Input 
            required 
            value={formData.videoUrl} 
            onChange={e => setFormData({...formData, videoUrl: e.target.value})} 
          />
        </div>
      </div>

      <div className="grid grid-cols-3 gap-4">
        <div className="space-y-2">
          <Label>Year</Label>
          <Input 
            type="number" 
            required 
            value={formData.year} 
            onChange={e => setFormData({...formData, year: parseInt(e.target.value)})} 
          />
        </div>
        <div className="space-y-2">
          <Label>Rating</Label>
          <Input 
            required 
            value={formData.rating} 
            onChange={e => setFormData({...formData, rating: e.target.value})} 
          />
        </div>
        <div className="space-y-2">
          <Label>Duration</Label>
          <Input 
            required 
            value={formData.duration} 
            placeholder="e.g. 120 min"
            onChange={e => setFormData({...formData, duration: e.target.value})} 
          />
        </div>
      </div>

      <div className="flex items-center gap-6 py-2 border-y border-border/50">
        <div className="flex items-center space-x-2">
          <Checkbox 
            id="isFree" 
            checked={formData.isFree} 
            onCheckedChange={(checked) => setFormData({...formData, isFree: checked as boolean})} 
          />
          <Label htmlFor="isFree">Free Movie</Label>
        </div>
        <div className="flex items-center space-x-2">
          <Checkbox 
            id="isFeatured" 
            checked={formData.isFeatured} 
            onCheckedChange={(checked) => setFormData({...formData, isFeatured: checked as boolean})} 
          />
          <Label htmlFor="isFeatured">Featured (Hero)</Label>
        </div>
      </div>

      <div className="flex justify-end pt-4">
        <Button type="submit" disabled={isPending}>{isPending ? "Saving..." : submitText}</Button>
      </div>
    </form>
  );

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <h1 className="text-3xl font-bold tracking-tight">Movie Library</h1>
          
          <div className="flex gap-4 w-full sm:w-auto">
            <div className="relative flex-1 sm:w-64">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search movies..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-9"
              />
            </div>
            
            <Dialog open={isCreateOpen} onOpenChange={setIsCreateOpen}>
              <DialogTrigger asChild>
                <Button className="gap-2" onClick={() => setFormData(defaultMovieForm)}>
                  <Plus size={16} /> Add Movie
                </Button>
              </DialogTrigger>
              <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                  <DialogTitle>Add New Movie</DialogTitle>
                </DialogHeader>
                {renderForm(handleCreate, "Add Movie", createMutation.isPending)}
              </DialogContent>
            </Dialog>
          </div>
        </div>

        <Dialog open={isEditOpen} onOpenChange={setIsEditOpen}>
          <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>Edit Movie</DialogTitle>
            </DialogHeader>
            {renderForm(handleUpdate, "Save Changes", updateMutation.isPending)}
          </DialogContent>
        </Dialog>

        <div className="border border-border/50 rounded-xl bg-card overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/50">
                <TableHead>Movie</TableHead>
                <TableHead>Genre</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={4} className="text-center py-8 text-muted-foreground">Loading movies...</TableCell>
                </TableRow>
              ) : moviesData?.movies && moviesData.movies.length > 0 ? (
                moviesData.movies.map((movie) => (
                  <TableRow key={movie.id}>
                    <TableCell>
                      <div className="flex items-center gap-3">
                        <img src={movie.imageUrl} alt={movie.title} className="w-10 h-14 object-cover rounded bg-muted" />
                        <div>
                          <p className="font-medium">{movie.title}</p>
                          <p className="text-xs text-muted-foreground">{movie.year} • {movie.duration}</p>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell>{movie.genre}</TableCell>
                    <TableCell>
                      <div className="flex gap-2">
                        {movie.isFree ? (
                          <Badge variant="outline" className="text-blue-500 border-blue-500/30">Free</Badge>
                        ) : (
                          <Badge variant="outline" className="text-amber-500 border-amber-500/30">Premium</Badge>
                        )}
                        {movie.isFeatured && (
                          <Badge className="bg-primary/20 text-primary border-none">Featured</Badge>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-2">
                        <Button variant="ghost" size="icon" onClick={() => handleEditOpen(movie)}>
                          <Edit size={16} />
                        </Button>
                        <Button variant="ghost" size="icon" className="text-destructive" onClick={() => handleDelete(movie.id)}>
                          <Trash2 size={16} />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              ) : (
                <TableRow>
                  <TableCell colSpan={4} className="text-center py-8 text-muted-foreground">No movies found</TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      </div>
    </AdminLayout>
  );
}