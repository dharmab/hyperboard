package web

import (
	"errors"
	"fmt"
	"html"
	"net/http"
	"slices"
	"sort"
	"strconv"
	"strings"

	"uuid"

	"github.com/dharmab/hyperboard/pkg/client"
	"github.com/dharmab/hyperboard/pkg/types"
	"github.com/rs/zerolog/log"
)

// handlePosts serves the posts listing page with search and infinite scroll support.
func (a *app) handlePosts(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	search := r.URL.Query().Get("search")
	if search == "" && !r.URL.Query().Has("search") {
		search = "sort:random"
	}
	cursor := r.URL.Query().Get("cursor")

	limit := 24
	if cursor != "" {
		limit = 48
	}
	params := &client.GetPostsParams{Limit: &limit}
	if search != "" {
		params.Search = &search
	}
	if cursor != "" {
		params.Cursor = &cursor
	}

	resp, err := a.api.GetPostsWithResponse(ctx, params)
	var loadErr string
	if err != nil {
		log.Error().Err(err).Str("search", search).Str("cursor", cursor).Msg("Failed to load posts")
		loadErr = fmt.Sprintf("Failed to load posts: %v", err)
	} else if resp.StatusCode() >= 400 {
		loadErr = fmt.Sprintf("Failed to load posts: %s", resp.Body)
	}

	posts := []types.Post{}
	nextCursor := ""
	if resp != nil && resp.JSON200 != nil {
		if resp.JSON200.Items != nil {
			posts = *resp.JSON200.Items
		}
		if resp.JSON200.Cursor != nil {
			nextCursor = *resp.JSON200.Cursor
		}
	}

	data := postsData{
		Posts:      posts,
		NextCursor: nextCursor,
		Search:     search,
		TagFilters: a.cfg.TagFilters,
		Error:      loadErr,
	}

	// HTMX partial request (search or infinite scroll)
	if r.Header.Get("HX-Request") == "true" {
		if loadErr != "" {
			http.Error(w, loadErr, http.StatusInternalServerError)
			return
		}
		a.renderTemplate(w, r, "posts-items", data)
		return
	}

	a.renderTemplate(w, r, "posts", data)
}

// handlePost serves the single post view and handles post deletion.
func (a *app) handlePost(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	id := r.PathValue("id")

	switch r.Method {
	case http.MethodGet:
		postID, err := uuid.Parse(id)
		if err != nil {
			a.renderTemplate(w, r, "post", postData{Error: fmt.Sprintf("Invalid post ID: %v", err)})
			return
		}
		resp, err := a.api.GetPostWithResponse(ctx, types.ID(postID))
		if err != nil || resp.JSON200 == nil {
			var errMsg string
			if err != nil {
				errMsg = fmt.Sprintf("Post not found: %v", err)
			} else {
				errMsg = fmt.Sprintf("Post not found: %s", resp.Body)
			}
			a.renderTemplate(w, r, "post", postData{Error: errMsg})
			return
		}
		post := *resp.JSON200

		var fileSize int64
		if headResp, err := a.media.head(ctx, "/api/v1/posts/"+postID.String()+"/content"); err == nil {
			_ = headResp.Body.Close()
			fileSize = headResp.ContentLength
		}

		isVideo := strings.HasPrefix(post.MimeType, "video/")

		var similarPosts []types.Post
		if !isVideo {
			similarLimit := 12
			if similarResp, err := a.api.GetSimilarPostsWithResponse(ctx, types.ID(postID), &client.GetSimilarPostsParams{Limit: &similarLimit}); err == nil && similarResp.JSON200 != nil {
				if similarResp.JSON200.Items != nil {
					similarPosts = *similarResp.JSON200.Items
				}
			}
		}

		a.renderTemplate(w, r, "post", postData{
			Post:         post,
			IsVideo:      isVideo,
			FileSize:     fileSize,
			SimilarPosts: similarPosts,
			QuickTag:     a.cfg.QuickTag,
		})

	case http.MethodDelete:
		postID, err := uuid.Parse(id)
		if err != nil {
			http.Error(w, fmt.Sprintf("Invalid post ID: %v", err), http.StatusBadRequest)
			return
		}
		resp, err := a.api.DeletePostWithResponse(ctx, types.ID(postID))
		if err != nil {
			http.Error(w, fmt.Sprintf("Failed to delete post: %v", err), http.StatusInternalServerError)
			return
		}
		if resp.StatusCode() >= 400 {
			http.Error(w, fmt.Sprintf("Failed to delete post: %s", resp.Body), http.StatusInternalServerError)
			return
		}
		w.Header().Set("HX-Redirect", "/")
		w.WriteHeader(http.StatusNoContent)
	}
}

func (a *app) handlePostNote(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPut {
		w.Header().Set("Allow", http.MethodPut)
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}

	if err := r.ParseForm(); err != nil {
		if _, ok := errors.AsType[*http.MaxBytesError](err); ok {
			http.Error(w, "Request body too large", http.StatusRequestEntityTooLarge)
			return
		}
		http.Error(w, "Invalid form data", http.StatusBadRequest)
		return
	}

	ctx := r.Context()
	id := r.PathValue("id")
	note := r.Form.Get("note")

	postID, err := uuid.Parse(id)
	if err != nil {
		http.Error(w, "Invalid post ID", http.StatusBadRequest)
		return
	}
	resp, err := a.api.GetPostWithResponse(ctx, types.ID(postID))
	if err != nil || resp.JSON200 == nil {
		http.Error(w, "Post not found", http.StatusNotFound)
		return
	}
	post := *resp.JSON200
	post.Note = note
	putResp, err := a.api.PutPostWithResponse(ctx, types.ID(postID), client.NewPostUpdateRequest(post))
	if err != nil || putResp.StatusCode() >= 400 {
		http.Error(w, "Failed to save note", http.StatusInternalServerError)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (a *app) handlePostTags(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	id := r.PathValue("id")

	postID, err := uuid.Parse(id)
	if err != nil {
		http.Error(w, "Invalid post ID", http.StatusBadRequest)
		return
	}
	resp, err := a.api.GetPostWithResponse(ctx, types.ID(postID))
	if err != nil || resp.JSON200 == nil {
		http.Error(w, "Post not found", http.StatusNotFound)
		return
	}
	post := *resp.JSON200
	var reloadedPost *types.Post

	switch r.Method {
	case http.MethodPost:
		tagName := strings.TrimSpace(r.FormValue("q"))
		if tagName == "" {
			break
		}
		if slices.Contains(post.Tags, tagName) {
			break
		}

		post.Tags = append(post.Tags, tagName)
		putResp, err := a.api.PutPostWithResponse(ctx, types.ID(postID), client.NewPostUpdateRequest(post))
		if err == nil {
			if putResp.StatusCode() < 400 {
				break
			}
		}

		reconcileResp, err := a.api.GetPostWithResponse(ctx, types.ID(postID))
		if err != nil {
			http.Error(w, "Failed to add tag", http.StatusInternalServerError)
			return
		}
		postMissing := reconcileResp.JSON200 == nil
		tagMissing := false
		if !postMissing {
			tagMissing = !slices.Contains(reconcileResp.JSON200.Tags, tagName)
		}
		if postMissing || tagMissing {
			http.Error(w, "Failed to add tag", http.StatusInternalServerError)
			return
		}
		reloadedPost = reconcileResp.JSON200
	case http.MethodDelete:
		tagToRemove := r.PathValue("tag")
		newTags := []types.TagName{}
		for _, t := range post.Tags {
			if t != tagToRemove {
				newTags = append(newTags, t)
			}
		}
		post.Tags = newTags
		putResp, err := a.api.PutPostWithResponse(ctx, types.ID(postID), client.NewPostUpdateRequest(post))
		if err != nil || putResp.StatusCode() >= 400 {
			http.Error(w, "Failed to remove tag", http.StatusInternalServerError)
			return
		}
	}

	if reloadedPost == nil {
		reResp, err := a.api.GetPostWithResponse(ctx, types.ID(postID))
		if err != nil || reResp.JSON200 == nil {
			http.Error(w, "Failed to reload post", http.StatusInternalServerError)
			return
		}
		reloadedPost = reResp.JSON200
	}
	if r.Method == http.MethodPost {
		w.Header().Set("HX-Trigger", "postTagsUpdated")
	}
	a.renderTemplate(w, r, "post-tags", postData{Post: *reloadedPost, QuickTag: a.cfg.QuickTag, IsOOB: true})
}

func (a *app) handleSearchJSON(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	search := r.URL.Query().Get("search")
	cursor := r.URL.Query().Get("cursor")
	limit := 24
	if l := r.URL.Query().Get("limit"); l != "" {
		if parsed, err := strconv.Atoi(l); err == nil && parsed > 0 && parsed <= 100 {
			limit = parsed
		}
	}

	params := &client.GetPostsParams{Limit: &limit}
	if search != "" {
		params.Search = &search
	}
	if cursor != "" {
		params.Cursor = &cursor
	}

	resp, err := a.api.GetPostsWithResponse(ctx, params)
	if err != nil {
		http.Error(w, "Failed to search posts", http.StatusInternalServerError)
		return
	}
	if resp.StatusCode() >= 400 {
		http.Error(w, string(resp.Body), resp.StatusCode())
		return
	}

	w.Header().Set("Content-Type", "application/json")
	_, _ = w.Write(resp.Body)
}

// handleReplaceThumbnail replaces a post's thumbnail with the image in the
// request body. The post page uses it to upload the displayed video frame.
func (a *app) handleReplaceThumbnail(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	id := r.PathValue("id")

	postID, err := uuid.Parse(id)
	if err != nil {
		http.Error(w, "Invalid post ID", http.StatusBadRequest)
		return
	}

	contentType := r.Header.Get("Content-Type")
	if !strings.HasPrefix(contentType, "image/") {
		http.Error(w, "Thumbnail must be an image", http.StatusUnsupportedMediaType)
		return
	}

	resp, err := a.api.ReplacePostThumbnailWithBodyWithResponse(ctx, types.ID(postID), contentType, r.Body)
	if err != nil {
		http.Error(w, fmt.Sprintf("Failed to replace thumbnail: %v", err), http.StatusInternalServerError)
		return
	}
	if resp.StatusCode() >= 400 {
		http.Error(w, fmt.Sprintf("Failed to replace thumbnail: %s", resp.Body), resp.StatusCode())
		return
	}

	log.Info().Stringer("id", postID).Msg("replaced post thumbnail")
	w.WriteHeader(http.StatusNoContent)
}

func (a *app) handleTagSuggestions(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	q := r.URL.Query().Get("q")
	postIDStr := r.URL.Query().Get("post")
	exclude := r.URL.Query().Get("exclude")

	// Load existing post tags to exclude from suggestions
	excludeTags := map[string]bool{}
	if postIDStr != "" {
		if postID, err := uuid.Parse(postIDStr); err == nil {
			if resp, err := a.api.GetPostWithResponse(ctx, types.ID(postID)); err == nil && resp.JSON200 != nil {
				for _, t := range resp.JSON200.Tags {
					excludeTags[t] = true
				}
			}
		}
	}
	if exclude != "" {
		excludeTags[exclude] = true
	}

	// Paginate through all tags
	var allTags []types.Tag
	var cursor *string
	for {
		limit := 1000
		params := &client.GetTagsParams{Limit: &limit, Cursor: cursor}
		resp, err := a.api.GetTagsWithResponse(ctx, params)
		if err != nil || resp.JSON200 == nil {
			break
		}
		if resp.JSON200.Items != nil {
			allTags = append(allTags, *resp.JSON200.Items...)
		}
		if resp.JSON200.Cursor == nil || *resp.JSON200.Cursor == "" {
			break
		}
		cursor = resp.JSON200.Cursor
	}

	// Return empty response when query is empty
	if q == "" {
		w.Header().Set("Content-Type", "text/html")
		return
	}

	// Filter and collect matching tags
	var filtered []types.Tag
	for _, tag := range allTags {
		if excludeTags[tag.Name] {
			continue
		}
		if !strings.Contains(strings.ToLower(tag.Name), strings.ToLower(q)) {
			continue
		}
		filtered = append(filtered, tag)
	}

	// Sort by post count descending
	sort.Slice(filtered, func(i, j int) bool {
		ci, cj := 0, 0
		if filtered[i].PostCount != nil {
			ci = *filtered[i].PostCount
		}
		if filtered[j].PostCount != nil {
			cj = *filtered[j].PostCount
		}
		return ci > cj
	})

	// Cap at 20 results
	if len(filtered) > 20 {
		filtered = filtered[:20]
	}

	w.Header().Set("Content-Type", "text/html")
	for _, tag := range filtered {
		count := 0
		if tag.PostCount != nil {
			count = *tag.PostCount
		}
		escapedName := html.EscapeString(tag.Name)
		_, _ = fmt.Fprintf(w, `<div class="ac-item" data-value="%s">%s <span class="ac-count">(%d)</span></div>`, escapedName, escapedName, count)
	}
}
