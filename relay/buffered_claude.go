package relay

import (
	"errors"
	"maps"
	"strings"

	"github.com/QuantumNous/new-api/common"
)

type claudeFields = map[string]common.RawMessage

type bufferedClaude struct {
	message claudeFields
	content []claudeFields
	open    map[int]*bufferedClaudeBlock
	stopped bool
	err     error
}

type bufferedClaudeBlock struct {
	fields    claudeFields
	parts     map[string]*strings.Builder
	citations []common.RawMessage
}

func (b *bufferedClaude) add(data []byte) (done bool, err error) {
	if b.err != nil {
		return false, b.err
	}
	defer func() { b.err = err }()
	var event struct {
		Type    string            `json:"type"`
		Index   *int              `json:"index"`
		Message claudeFields      `json:"message"`
		Block   claudeFields      `json:"content_block"`
		Delta   claudeFields      `json:"delta"`
		Usage   claudeFields      `json:"usage"`
		Error   common.RawMessage `json:"error"`
	}
	if err := common.Unmarshal(data, &event); err != nil {
		return false, err
	}
	if event.Type == "error" || len(event.Error) > 0 && common.GetJsonType(event.Error) != "null" {
		return false, errors.New("Claude stream returned an error event")
	}
	if b.stopped || event.Type == "" {
		return false, errors.New("unexpected Claude stream event")
	}
	switch event.Type {
	case "message_start":
		if b.message != nil || event.Message == nil {
			return false, errors.New("invalid Claude message_start")
		}
		b.message = event.Message
		if b.message["type"] == nil {
			b.message["type"] = common.RawMessage(`"message"`)
		}
		if b.message["role"] == nil {
			b.message["role"] = common.RawMessage(`"assistant"`)
		}
		if raw := b.message["content"]; raw != nil {
			if err := common.Unmarshal(raw, &b.content); err != nil {
				return false, err
			}
		}
		if b.content == nil {
			b.content = []claudeFields{}
		}
		b.open = make(map[int]*bufferedClaudeBlock)
	case "content_block_start":
		// Grow only by one received block, never by a provider-supplied index.
		if b.message == nil || event.Index == nil || *event.Index != len(b.content) || common.GetJsonType(event.Block["type"]) != "string" {
			return false, errors.New("invalid Claude content_block_start")
		}
		b.content = append(b.content, event.Block)
		b.open[*event.Index] = &bufferedClaudeBlock{fields: event.Block, parts: make(map[string]*strings.Builder)}
	case "content_block_delta", "content_block_stop":
		if event.Index == nil || b.open[*event.Index] == nil {
			return false, errors.New("no matching open Claude content block")
		}
		block := b.open[*event.Index]
		if event.Type == "content_block_delta" {
			return false, block.add(event.Delta)
		}
		delete(b.open, *event.Index)
		return false, block.finish()
	case "message_delta":
		if b.message == nil {
			return false, errors.New("Claude message_delta without message_start")
		}
		maps.Copy(b.message, event.Delta)
		if event.Usage != nil {
			return false, b.mergeUsage(event.Usage)
		}
	case "message_stop":
		if b.message == nil || len(b.open) != 0 {
			return false, errors.New("incomplete Claude message at message_stop")
		}
		b.stopped = true
		return true, nil
	}
	return false, nil
}

func (b *bufferedClaude) result() ([]byte, error) {
	if b.err != nil {
		return nil, b.err
	}
	if !b.stopped {
		return nil, errors.New("Claude stream ended without message_stop")
	}
	content, err := common.Marshal(b.content)
	if err != nil {
		return nil, err
	}
	b.message["content"] = content
	return common.Marshal(b.message)
}

// Usage counters are cumulative. Keep fields omitted by later snapshots,
// including individual cache creation and server tool counts.
func (b *bufferedClaude) mergeUsage(delta claudeFields) error {
	usage := make(claudeFields)
	if raw := b.message["usage"]; common.GetJsonType(raw) == "object" {
		if err := common.Unmarshal(raw, &usage); err != nil {
			return err
		}
	}
	for key, value := range delta {
		if common.GetJsonType(value) == "object" && common.GetJsonType(usage[key]) == "object" {
			var details claudeFields
			if err := common.Unmarshal(usage[key], &details); err != nil {
				return err
			}
			var patch claudeFields
			if err := common.Unmarshal(value, &patch); err != nil {
				return err
			}
			maps.Copy(details, patch)
			merged, err := common.Marshal(details)
			if err != nil {
				return err
			}
			value = merged
		}
		usage[key] = value
	}
	raw, err := common.Marshal(usage)
	b.message["usage"] = raw
	return err
}

func (c *bufferedClaudeBlock) add(delta claudeFields) error {
	kind := common.JsonRawMessageToString(delta["type"])
	delete(delta, "type")
	switch kind {
	case "":
		return errors.New("missing Claude content delta type")
	case "text_delta", "thinking_delta", "signature_delta", "input_json_delta":
		key := strings.TrimSuffix(kind, "_delta")
		if kind == "input_json_delta" {
			key = "partial_json"
		}
		if common.GetJsonType(delta[key]) != "string" {
			return errors.New("invalid Claude content delta")
		}
		part := c.parts[key]
		if part == nil {
			part = new(strings.Builder)
			part.WriteString(common.JsonRawMessageToString(c.fields[key]))
			c.parts[key] = part
		}
		part.WriteString(common.JsonRawMessageToString(delta[key]))
		delete(delta, key)
	case "citations_delta":
		if common.GetJsonType(delta["citation"]) != "object" {
			return errors.New("invalid Claude citation")
		}
		if raw := c.fields["citations"]; c.citations == nil && raw != nil {
			if err := common.Unmarshal(raw, &c.citations); err != nil {
				return err
			}
		}
		c.citations = append(c.citations, delta["citation"])
		delete(delta, "citation")
	}
	maps.Copy(c.fields, delta)
	return nil
}

func (c *bufferedClaudeBlock) finish() error {
	for key, part := range c.parts {
		if key == "partial_json" {
			var input claudeFields
			if err := common.UnmarshalJsonStr(part.String(), &input); err != nil || input == nil {
				return errors.New("invalid Claude tool input JSON object")
			}
			c.fields["input"] = common.RawMessage(part.String())
			continue
		}
		raw, err := common.Marshal(part.String())
		if err != nil {
			return err
		}
		c.fields[key] = raw
	}
	if common.JsonRawMessageToString(c.fields["type"]) == "tool_use" && common.GetJsonType(c.fields["input"]) != "object" {
		return errors.New("missing or invalid Claude tool input")
	}
	if c.citations != nil {
		raw, err := common.Marshal(c.citations)
		if err != nil {
			return err
		}
		c.fields["citations"] = raw
	}
	return nil
}
