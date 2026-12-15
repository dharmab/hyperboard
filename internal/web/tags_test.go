package web

import (
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
	"time"

	"github.com/dharmab/hyperboard/pkg/client"
	"github.com/dharmab/hyperboard/pkg/types"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestHandleTags(t *testing.T) {
	t.Parallel()
	now := time.Now().UTC()
	tags := []types.Tag{{Name: "test-tag", CreatedAt: now, UpdatedAt: now}}
	cats := []types.TagCategory{}

	app := newTestApp(t, http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.HasPrefix(r.URL.Path, "/api/v1/tags") {
			jsonResponse(w, http.StatusOK, client.TagsResponse{Items: &tags})
			return
		}
		if strings.HasPrefix(r.URL.Path, "/api/v1/tagCategories") {
			jsonResponse(w, http.StatusOK, client.TagCategoriesResponse{Items: &cats})
			return
		}
		http.NotFound(w, r)
	}))

	req := httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/tags", nil)
	w := httptest.NewRecorder()
	app.handleTags(w, req)

	body := w.Body.String()
	require.Equal(t, http.StatusOK, w.Code, "body = %s", body)
	assert.Contains(t, body, "test-tag")
}

func TestHandleTags_SortedByPostCount(t *testing.T) {
	t.Parallel()
	now := time.Now().UTC()
	one, five := 1, 5
	tags := []types.Tag{
		{Name: "no-count", CreatedAt: now, UpdatedAt: now},
		{Name: "one-post-b", PostCount: &one, CreatedAt: now, UpdatedAt: now},
		{Name: "one-post-a", PostCount: &one, CreatedAt: now, UpdatedAt: now},
		{Name: "five-posts", PostCount: &five, CreatedAt: now, UpdatedAt: now},
	}
	cats := []types.TagCategory{}

	app := newTestApp(t, http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.HasPrefix(r.URL.Path, "/api/v1/tags") {
			jsonResponse(w, http.StatusOK, client.TagsResponse{Items: &tags})
			return
		}
		if strings.HasPrefix(r.URL.Path, "/api/v1/tagCategories") {
			jsonResponse(w, http.StatusOK, client.TagCategoriesResponse{Items: &cats})
			return
		}
		http.NotFound(w, r)
	}))

	req := httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/tags", nil)
	w := httptest.NewRecorder()
	app.handleTags(w, req)

	body := w.Body.String()
	require.Equal(t, http.StatusOK, w.Code, "body = %s", body)
	fiveIndex := strings.Index(body, `data-value="five-posts"`)
	oneAIndex := strings.Index(body, `data-value="one-post-a"`)
	oneBIndex := strings.Index(body, `data-value="one-post-b"`)
	noCountIndex := strings.Index(body, `data-value="no-count"`)
	require.NotEqual(t, -1, fiveIndex)
	require.NotEqual(t, -1, oneAIndex)
	require.NotEqual(t, -1, oneBIndex)
	require.NotEqual(t, -1, noCountIndex)
	assert.Less(t, fiveIndex, oneAIndex, "tags with more posts are listed first")
	assert.Less(t, oneAIndex, oneBIndex, "tags with equal post counts are listed by name")
	assert.Less(t, oneBIndex, noCountIndex, "tags without a post count are listed last")
}

func TestFetchAllTagCategories(t *testing.T) {
	t.Parallel()
	firstCursor := "next-page"
	requestCount := 0
	app := newTestApp(t, http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		assert.Equal(t, "/api/v1/tagCategories", r.URL.Path)
		assert.Equal(t, "64", r.URL.Query().Get("limit"))
		requestCount++
		if requestCount == 1 {
			assert.Empty(t, r.URL.Query().Get("cursor"))
			jsonResponse(w, http.StatusOK, client.TagCategoriesResponse{
				Items:  &[]types.TagCategory{{Name: "first", Color: "#111111"}},
				Cursor: &firstCursor,
			})
			return
		}
		assert.Equal(t, firstCursor, r.URL.Query().Get("cursor"))
		jsonResponse(w, http.StatusOK, client.TagCategoriesResponse{
			Items: &[]types.TagCategory{{Name: "second", Color: "#222222"}},
		})
	}))

	categories, err := app.fetchAllTagCategories(t.Context())
	require.NoError(t, err)
	assert.Equal(t, []string{"first", "second"}, []string{categories[0].Name, categories[1].Name})
	assert.Equal(t, 2, requestCount)
}

func TestHandleTagConvertToAlias(t *testing.T) {
	t.Parallel()
	now := time.Now().UTC()

	app := newTestApp(t, http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodPost && strings.Contains(r.URL.Path, "/convert-to-alias") {
			jsonResponse(w, http.StatusOK, types.Tag{Name: "target-tag", CreatedAt: now, UpdatedAt: now})
			return
		}
		http.NotFound(w, r)
	}))

	form := strings.NewReader("target=target-tag")
	req := httptest.NewRequestWithContext(t.Context(), http.MethodPost, "/tags/source-tag/convert-to-alias", form)
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	req.SetPathValue("name", "source-tag")
	w := httptest.NewRecorder()
	app.handleTagConvertToAlias(w, req)

	body := w.Body.String()
	location := w.Header().Get("Location")
	require.Equal(t, http.StatusSeeOther, w.Code, "body = %s", body)
	assert.Equal(t, "/tags/target-tag", location)
}

func TestHandleTagConvertToAlias_PathEscapesRedirectTarget(t *testing.T) {
	t.Parallel()

	app := newTestApp(t, http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodPost && strings.Contains(r.URL.Path, "/convert-to-alias") {
			jsonResponse(w, http.StatusOK, types.Tag{Name: "target/name ?#"})
			return
		}
		http.NotFound(w, r)
	}))

	form := url.Values{"target": {"target/name ?#"}}
	req := httptest.NewRequestWithContext(t.Context(), http.MethodPost, "/tags/source-tag/convert-to-alias", strings.NewReader(form.Encode()))
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	req.SetPathValue("name", "source-tag")
	w := httptest.NewRecorder()
	app.handleTagConvertToAlias(w, req)

	require.Equal(t, http.StatusSeeOther, w.Code, "body = %s", w.Body.String())
	assert.Equal(t, "/tags/target%2Fname%20%3F%23", w.Header().Get("Location"))
}

func TestHandleTagConvertToAlias_EmptyTarget(t *testing.T) {
	t.Parallel()
	app := newTestApp(t, http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		http.NotFound(w, r)
	}))

	req := httptest.NewRequestWithContext(t.Context(), http.MethodPost, "/tags/source-tag/convert-to-alias", nil)
	req.SetPathValue("name", "source-tag")
	w := httptest.NewRecorder()
	app.handleTagConvertToAlias(w, req)

	assert.Equal(t, http.StatusBadRequest, w.Code)
}

func TestHandleTagConvertToAlias_SameTarget(t *testing.T) {
	t.Parallel()
	app := newTestApp(t, http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		http.NotFound(w, r)
	}))

	form := strings.NewReader("target=source-tag")
	req := httptest.NewRequestWithContext(t.Context(), http.MethodPost, "/tags/source-tag/convert-to-alias", form)
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	req.SetPathValue("name", "source-tag")
	w := httptest.NewRecorder()
	app.handleTagConvertToAlias(w, req)

	assert.Equal(t, http.StatusBadRequest, w.Code)
}
