DROP POLICY IF EXISTS "Reviews are viewable by authenticated users" ON public.reviews;
CREATE POLICY "Visible reviews, own reviews or moderators" ON public.reviews
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id OR COALESCE(is_hidden, false) = false OR public.is_moderator_or_admin(auth.uid()));

DROP POLICY IF EXISTS "Reactions are viewable by authenticated users" ON public.review_reactions;
CREATE POLICY "Users can view their own review reactions" ON public.review_reactions
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Reactions are viewable by authenticated users" ON public.activity_reactions;
CREATE POLICY "Reactions visible to who can see the entry" ON public.activity_reactions
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id OR EXISTS (SELECT 1 FROM public.anime_entries e WHERE e.id = activity_reactions.anime_entry_id));

DROP POLICY IF EXISTS "Service role can delete old error logs" ON public.error_logs;
DROP POLICY IF EXISTS "Anyone can insert error logs" ON public.error_logs;
CREATE POLICY "Users can insert their own error logs" ON public.error_logs
  FOR INSERT TO authenticated
  WITH CHECK (user_id IS NULL OR user_id = auth.uid());