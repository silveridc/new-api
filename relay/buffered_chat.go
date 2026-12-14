package relay

import (
	"errors"
	"maps"
	"slices"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/relaykit/dto"
)

// A choice can receive interleaved deltas for several parallel tools. Index
// maps also keep a malformed upstream index from allocating a sparse slice.
type bufferedChat struct {
	envelope map[string]common.RawMessage
	choices  map[int]*bufferedChoice
}

type bufferedChoice struct {
	role, finish                                  string
	content, reasoning, reasoningContent, refusal strings.Builder
	tools                                         map[int]*bufferedTool
	function                                      bufferedTool
	annotations, logprobs                         []common.RawMessage
}

type bufferedTool struct {
	id, kind   string
	name, args strings.Builder
}

func (t *bufferedTool) appendFunction(delta dto.FunctionResponse) {
	t.name.WriteString(delta.Name)
	t.args.WriteString(delta.Arguments)
}

func (t *bufferedTool) value() dto.FunctionResponse {
	return dto.FunctionResponse{Name: t.name.String(), Arguments: t.args.String()}
}

func (b *bufferedChat) add(data []byte) (bool, error) {
	var frame map[string]common.RawMessage
	if err := common.Unmarshal(data, &frame); err != nil {
		return false, err
	}
	if raw := frame["error"]; len(raw) > 0 && string(raw) != "null" {
		return false, errors.New("upstream returned a chat error")
	}
	var choices []struct {
		Index  int
		Finish string `json:"finish_reason"`
		Delta  struct {
			Role, Content, Reasoning, Refusal string
			ReasoningContent                  string                 `json:"reasoning_content"`
			ToolCalls                         []dto.ToolCallResponse `json:"tool_calls"`
			Function                          *dto.FunctionResponse  `json:"function_call"`
			Annotations                       []common.RawMessage
		}
		Logprobs *struct{ Content []common.RawMessage }
	}
	if raw := frame["choices"]; len(raw) != 0 {
		if err := common.Unmarshal(raw, &choices); err != nil {
			return false, err
		}
	}
	if b.envelope == nil {
		b.envelope = make(map[string]common.RawMessage)
		b.choices = make(map[int]*bufferedChoice)
	}
	// A usage-only chunk may follow the last finish_reason.
	for _, key := range []string{"id", "model", "created", "system_fingerprint", "service_tier", "usage"} {
		if raw := frame[key]; len(raw) != 0 && string(raw) != "null" {
			b.envelope[key] = raw
		}
	}
	for _, part := range choices {
		if part.Index < 0 {
			return false, errors.New("invalid chat choice index")
		}
		choice := b.choices[part.Index]
		if choice == nil {
			choice = &bufferedChoice{role: "assistant"}
			b.choices[part.Index] = choice
		}
		d := part.Delta
		if d.Role != "" {
			choice.role = d.Role
		}
		if part.Finish != "" {
			choice.finish = part.Finish
		}
		choice.content.WriteString(d.Content)
		choice.reasoning.WriteString(d.Reasoning)
		choice.reasoningContent.WriteString(d.ReasoningContent)
		choice.refusal.WriteString(d.Refusal)
		choice.annotations = append(choice.annotations, d.Annotations...)
		if part.Logprobs != nil {
			choice.logprobs = append(choice.logprobs, part.Logprobs.Content...)
		}
		if d.Function != nil {
			choice.function.appendFunction(*d.Function)
		}
		for i, delta := range d.ToolCalls {
			if delta.Index != nil {
				i = *delta.Index
			}
			if i < 0 {
				return false, errors.New("invalid chat tool index")
			}
			if choice.tools == nil {
				choice.tools = make(map[int]*bufferedTool)
			}
			tool := choice.tools[i]
			if tool == nil {
				tool = &bufferedTool{kind: "function"}
				choice.tools[i] = tool
			}
			if delta.ID != "" {
				tool.id = delta.ID
			}
			if kind, ok := delta.Type.(string); ok && kind != "" {
				tool.kind = kind
			}
			tool.appendFunction(delta.Function)
		}
	}
	return false, nil
}

func (b *bufferedChat) result() ([]byte, error) {
	if len(b.choices) == 0 {
		return nil, errors.New("empty chat stream")
	}
	choices := make([]map[string]any, 0, len(b.choices))
	for _, index := range slices.Sorted(maps.Keys(b.choices)) {
		c := b.choices[index]
		if c.finish == "" {
			return nil, errors.New("chat stream ended without finish_reason")
		}
		msg := map[string]any{"role": c.role, "content": nil}
		if c.content.Len() > 0 || len(c.tools) == 0 && c.function.name.Len() == 0 {
			msg["content"] = c.content.String()
		}
		if c.reasoning.Len() > 0 {
			msg["reasoning"] = c.reasoning.String()
		}
		if c.reasoningContent.Len() > 0 {
			msg["reasoning_content"] = c.reasoningContent.String()
		}
		if c.refusal.Len() > 0 {
			msg["refusal"] = c.refusal.String()
		}
		if len(c.annotations) > 0 {
			msg["annotations"] = c.annotations
		}
		if c.function.name.Len() > 0 {
			msg["function_call"] = c.function.value()
		}
		if len(c.tools) > 0 {
			tools := make([]dto.ToolCallResponse, 0, len(c.tools))
			for _, id := range slices.Sorted(maps.Keys(c.tools)) {
				t := c.tools[id]
				tools = append(tools, dto.ToolCallResponse{ID: t.id, Type: t.kind, Function: t.value()})
			}
			msg["tool_calls"] = tools
		}
		choice := map[string]any{"index": index, "message": msg, "finish_reason": c.finish, "logprobs": nil}
		if len(c.logprobs) > 0 {
			choice["logprobs"] = map[string]any{"content": c.logprobs}
		}
		choices = append(choices, choice)
	}
	encoded, err := common.Marshal(choices)
	if err != nil {
		return nil, err
	}
	b.envelope["choices"] = encoded
	b.envelope["object"] = common.RawMessage(`"chat.completion"`)
	return common.Marshal(b.envelope)
}
