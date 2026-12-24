#!/usr/bin/env python3
"""Tạo phím tắt iPhone "Sức khoẻ QWS" → public/health/qws-suc-khoe.shortcut (24/12/2026).

Chạy trên Mac đã đăng nhập iCloud:  python3 scripts/make-health-shortcut.py
File KHÔNG chứa mã bí mật: lúc thêm phím tắt, iPhone hỏi mã rồi mới lưu vào máy.
Cấu trúc action tham khảo tài liệu định dạng Phím tắt (Find Health Samples: lọc Type bằng Enumeration).
"""
import plistlib, subprocess, sys, tempfile, uuid
from pathlib import Path

URL = "https://dbfffwtnxhytcoczhxhf.supabase.co/functions/v1/qws-health-ingest"
OUT = Path(__file__).resolve().parent.parent / "public/health/qws-suc-khoe.shortcut"
OBJ = "\ufffc"
ISO = {"Type": "WFDateFormatVariableAggrandizement", "WFDateFormatStyle": "ISO 8601", "WFISO8601IncludeTime": True}

# (tên trường gửi đi, nhãn trong "Tìm mẫu sức khoẻ", các chi tiết cần lấy)
KINDS = [
    ("hr", "Heart Rate", ["Value", "Start Date"]),
    ("sleep", "Sleep", ["Value", "Start Date", "End Date", "Source"]),
    ("steps", "Steps", ["Value", "Start Date", "Source"]),
    ("dist", "Walking + Running Distance", ["Value", "Start Date", "Source", "Unit"]),
    ("kcal", "Active Calories", ["Value", "Start Date", "Source"]),
]
SUFFIX = {"Value": "value", "Start Date": "start", "End Date": "end", "Source": "source", "Unit": "unit"}


def new_id():
    return str(uuid.uuid4()).upper()


def action(identifier, **params):
    return {"WFWorkflowActionIdentifier": "is.workflow.actions." + identifier, "WFWorkflowActionParameters": params}


def ref(uid, name, *aggr):
    v = {"OutputName": name, "OutputUUID": uid, "Type": "ActionOutput"}
    if aggr:
        v["Aggrandizements"] = list(aggr)
    return v


def token_string(value):
    return {"Value": {"string": OBJ, "attachmentsByRange": {"{0, 1}": value}}, "WFSerializationType": "WFTextTokenString"}


def plain(text):
    return {"Value": {"string": text}, "WFSerializationType": "WFTextTokenString"}


def find_samples(uid, label):
    return action("filter.health.quantity", UUID=uid, WFContentItemFilter={
        "WFSerializationType": "WFContentPredicateTableTemplate",
        "Value": {
            "WFActionParameterFilterPrefix": 1,
            "WFContentPredicateBoundedDate": False,
            "WFActionParameterFilterTemplates": [
                {"Bounded": True, "Operator": 4, "Property": "Type", "Removable": False,
                 "Values": {"Enumeration": {"Value": label, "WFSerializationType": "WFStringSubstitutableState"}}},
                # trong 2 ngày gần nhất (1001 = "is in the last", đơn vị 16 = ngày)
                {"Bounded": True, "Operator": 1001, "Property": "Start Date", "Removable": False,
                 "Values": {"Number": "2", "Unit": 16}},
            ],
        },
    })


def build():
    key_id = new_id()
    actions = [action("gettext", UUID=key_id, WFTextActionText="")]
    fields = [("key", ref(key_id, "Text"))]
    details = []
    for prefix, label, props in KINDS:
        found = new_id()
        actions.append(find_samples(found, label))
        for prop in props:
            got = new_id()
            details.append(action("properties.health.quantity", UUID=got, WFContentItemPropertyName=prop,
                                  WFInput={"Value": ref(found, "Health Samples"), "WFSerializationType": "WFTextTokenAttachment"}))
            fields.append((f"{prefix}_{SUFFIX[prop]}", ref(got, prop, ISO) if "Date" in prop else ref(got, prop)))
    # lấy hết 5 loại mẫu trước, rồi mới đọc chi tiết
    actions += details
    sent = new_id()
    actions.append(action("downloadurl", UUID=sent, WFURL=URL, WFHTTPMethod="POST", WFHTTPBodyType="JSON", WFJSONValues={
        "WFSerializationType": "WFDictionaryFieldValue",
        "Value": {"WFDictionaryFieldValueItems": [{"WFItemType": 0, "WFKey": plain(k), "WFValue": token_string(v)} for k, v in fields]},
    }))
    actions.append(action("notification", UUID=new_id(), WFNotificationActionTitle="Sức khoẻ",
                          WFNotificationActionBody=token_string(ref(sent, "Contents of URL")), WFNotificationActionSound=False))
    return {
        "WFWorkflowName": "Sức khoẻ QWS",
        "WFWorkflowClientVersion": "2700.0.4",
        "WFWorkflowMinimumClientVersion": 900,
        "WFWorkflowMinimumClientVersionString": "900",
        "WFWorkflowIcon": {"WFWorkflowIconStartColor": 4282601983, "WFWorkflowIconGlyphNumber": 59511},
        "WFWorkflowImportQuestions": [{"ActionIndex": 0, "Category": "Parameter", "DefaultValue": "", "ParameterKey": "WFTextActionText",
                                       "Text": "Dán mã lấy từ app (Sức khoẻ → Cài đặt → iPhone & vòng tay)"}],
        "WFWorkflowActions": actions,
        "WFWorkflowTypes": [],
        "WFWorkflowInputContentItemClasses": [],
        "WFWorkflowOutputContentItemClasses": [],
    }


def main():
    with tempfile.TemporaryDirectory() as tmp:
        unsigned = Path(tmp) / "unsigned.shortcut"
        unsigned.write_bytes(plistlib.dumps(build(), fmt=plistlib.FMT_BINARY))
        OUT.parent.mkdir(parents=True, exist_ok=True)
        r = subprocess.run(["shortcuts", "sign", "--mode", "anyone", "--input", str(unsigned), "--output", str(OUT)], capture_output=True, text=True)
        if r.returncode or not OUT.exists():
            sys.exit("Ký phím tắt thất bại:\n" + r.stderr[-800:])
    print(OUT, OUT.stat().st_size, "bytes")


if __name__ == "__main__":
    main()
